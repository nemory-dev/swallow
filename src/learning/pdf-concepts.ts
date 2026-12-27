import type { PdfFigure, ReadingUnit, StudyDocument } from '../shared/types.js';
import { unitPage } from './pdf.js';
import { tableCells } from './pdf-study.js';

export interface ReadingConcept {
  reference?: boolean;
  number?: number;
  start?: number;
  end?: number;
  title: string;
  units: ReadingUnit[];
  firstPage: number;
  lastPage: number;
}
type Span = { start: number; end: number; page: number };
export type ConceptBlock = Span & (
  | { kind: 'text'; text: string }
  | { kind: 'table'; title: string; rows: string[][]; starts: number[] }
  | { kind: 'figure'; figure: PdfFigure }
  | { kind: 'original'; unit: ReadingUnit }
);

const captions = /^(?:그림|표|Fig(?:ure)?\.?|Table)\s*\d+/i;

const cached = new WeakMap<StudyDocument, ReadingConcept[]>();


function scanConcepts(doc: StudyDocument) {
  const groups: ReadingConcept[] = [];
  let size = 0, tail = '';
  for (const unit of doc.units) {
    const page = unitPage(doc, unit)!;
    const seg = page.segments?.find(s => s.end === unit.end);
    const prev = groups.at(-1);
    const text = unit.text.trim();
    const heading = text === unit.section && !seg?.region;
    const blank = page.method === 'empty';
    const complete = /[.!?。][”’"')\]]?$/.test(tail);
    const boundary = prev && (heading && size > 160 ||
      (size >= 1500 && complete && !seg?.region && !/^(?:이 |위 |따라서|그림|여기서|\[그림|[0-9]+단계)/.test(text)) ||
      (page.page !== prev.lastPage && (size > 3100 || page.page - prev.firstPage >= 4)) ||
      (page.page !== prev.lastPage && prev.reference !== blank));
    const name = page.scan && !seg?.region ? text.split(/[?!。]\s|\.\s/)[0]!.slice(0,48) : unit.section;
    if (!prev || boundary) {
      groups.push({ title: name || unit.section, firstPage: page.page, lastPage: page.page, units: [unit], reference: blank });
      size = 0;
      tail = '';
    } else {
      if ((heading || /^PDF \d+쪽$/.test(prev.title)) && !seg?.region) prev.title = name;
      prev.units.push(unit);
      prev.lastPage = page.page;
    }
    size += seg?.region ? 210 : text.length;
    if (!seg?.region) tail = text;
  }
  return groups;
}

function numberConcepts(doc: StudyDocument, groups: ReadingConcept[]) {
  let count = 0;
  if (groups.every(g => g.reference)) groups.forEach(g => { g.reference = false; });
  for (const group of groups) if (!group.reference) group.number = ++count;
  cached.set(doc, groups);
  return groups;
}

// Reading groups are a projection over immutable evidence offsets, not new chunks.
// An unstructured page is kept separate unless a figure reference spans the break.
export function readingConcepts(doc: StudyDocument): ReadingConcept[] {
  const prior = cached.get(doc);
  if (prior) return prior;
  const groups: ReadingConcept[] = [];
  if (!doc.pdf?.pages.some(p => p.segments)) return groups;
  if (doc.pdf.pages.some(p => p.scan)) return numberConcepts(doc, scanConcepts(doc));
  let size = 0;
  for (const [index, unit] of doc.units.entries()) {
    const page = unitPage(doc, unit)!;
    const prev = groups.at(-1);
    const last = prev?.units.at(-1);
    const caption = captions.test(unit.text);
    const next = doc.units[index + 1];
    const illustration = !page.segments && next && captions.test(next.text) &&
      last && /(?:그림|Fig(?:ure)?\.?)\s*\d+/i.test(last.text) && unit.text.length < 200;
    const followImage = caption && last && !unitPage(doc, last)?.segments;
    const same = page.segments && last && last.section === unit.section;
    const lead = prev && prev.units.length === 1 && size <= 210 && last && !last.text.includes('\t')
      && /^(?:\d+[.\-]|§\d+\s|참고 문헌|references\b)/i.test(last.section)
      && !/^§\d+\.\d/.test(last.section);
    const setup = last && size < 650 && /데이터와 배칭|training data and batching/i.test(last.section)
      && /하드웨어와 스케줄|hardware and schedule/i.test(unit.section);
    const tableIntro = prev && same && size > 850 && unit.text.includes('\t') && !last.text.includes('\t') &&
      prev.units.filter(u => u.text.includes('\t')).length >= 2 && last.text.match(/\n\n([^\n]{5,90}(?:입니다|다|follows)[.:])\n\n$/);
    const split = same && (tableIntro ||
      (size >= 1800 && !caption && !unit.text.includes('\t') && !last.text.includes('\t') && !/^(?:이 |위 |아래 |따라서|그러나|여기서|\d+단계)/.test(unit.text)));
    if (!prev || (!illustration && !followImage && !setup && (!page.segments || (!same && !lead) || split))) {
      const start = tableIntro ? last.end - tableIntro[1]!.length - 2 : undefined;
      if (start && prev) prev.end = start;
      const title = tableIntro ? tableIntro[1]! : split ? unit.text.split(/[.\n]/)[0]!.slice(0,60) : unit.section;
      groups.push({ title, start, units: [unit], firstPage: page.page, lastPage: page.page });
      size = 0;
    } else {
      if (lead && !same) prev.title = unit.section;
      prev.units.push(unit);
      prev.lastPage = page.page;
    }
    size += unit.text.length;
  }
  for (const [i, group] of groups.entries()) {
    group.reference = /^참고\s*문헌/.test(group.units[0]!.section) || /^(?:목차|참고 문헌|참고문헌|공식 기술 블로그|읽는 순서|한눈에 보는 계보|이 .{1,8}의 구성|references\b|contents\b|용어집|glossary\b|\d+\.\s*논문 번역)/i.test(group.title)
      || (/^0[-.]/.test(group.title) && /용어|기호/.test(group.title))
      || (i === 0 && group.firstPage === 1 && /목차|의 구성|contents/i.test(groups[1]?.title ?? ''));
  }
  return numberConcepts(doc, groups);
}

export function conceptIndex(groups: ReadingConcept[], id: string) {
  return groups.findIndex(group => group.units.some(unit => unit.id === id));
}

/** The concept as shown, without labels that stand in for original page crops. */
export function conceptText(doc: StudyDocument, group: ReadingConcept): string {
  const start = group.start ?? group.units[0]!.start, end = group.end ?? group.units.at(-1)!.end;
  const text = group.units.map((unit, index) => {
    const segment = unitPage(doc, unit)?.segments?.find(s => s.end === unit.end);
    if (segment?.region && !segment.table) return '';
    return doc.source.slice(index ? unit.start : start, Math.min(end, unit.end));
  }).join('');
  return text.trim() ? text : doc.source.slice(start, end);
}

// Preserve row starts individually: repeated heading lines are still in the stored source.
export function conceptBlocks(doc: StudyDocument, group: ReadingConcept, figures: PdfFigure[]) {
  const blocks: ConceptBlock[] = [];
  if (group.start !== undefined) {
    blocks.push({ kind: 'text', page: group.firstPage, start: group.start, end: group.units[0]!.start-2,
      text: doc.source.slice(group.start, group.units[0]!.start).trimEnd() });
  }
  for (const unit of group.units) {
    const info = unitPage(doc, unit)!;
    const { page } = info;
    const media = figures.filter(f => f.page === page && f.offset >= unit.start && f.offset < unit.end);
    if (!info.segments && !media.length) {
      blocks.push({ kind: 'original', page, start: unit.start, end: unit.end, unit });
      continue;
    }
    const segment = info.segments?.find(s => s.end === unit.end);
    const table = segment?.table && tableCells(unit.text);
    if (segment?.region && media.length) {
      for (const figure of media) blocks.push({ kind: 'figure', page, start: figure.offset, end: figure.offset, figure });
      if (!table) continue; // The region's text is only its label, already shown with the image.
      media.length = 0;
    }
    if (table) {
      const previous = blocks.at(-1);
      let cursor = unit.start + (table.title ? table.title.length + 1 : 0);
      const starts = table.rows.map(row => {
        const position = cursor;
        cursor += row.join('\t').length + 1;
        return position;
      });
      if (previous?.kind === 'table' && previous.title === table.title &&
          previous.rows[0]!.join('\t') === table.rows[0]!.join('\t')) {
        previous.rows.push(...table.rows.slice(1));
        previous.starts.push(...starts.slice(1));
        previous.end = unit.end;
      } else blocks.push({ kind: 'table', ...table, starts, start: unit.start, end: unit.end, page });
      continue;
    }
    let cursor = unit.start;
    function addText(end: number) {
      if (!info.segments) return;
      const text = doc.source.slice(cursor, end);
      for (const part of text.split(/\n\n/)) {
        if (part.trim()) {
          const start = cursor + part.length - part.trimStart().length;
          blocks.push({ kind: 'text', start, end: start + part.trim().length, text: part.trim(), page });
        }
        cursor += part.length + 2;
      }
    }
    for (const figure of media) {
      addText(figure.offset);
      blocks.push({ kind: 'figure', page, start: figure.offset, end: figure.offset, figure });
      cursor = figure.offset;
    }
    addText(Math.min(group.end ?? unit.end, unit.end));
  }
  const indented = new Set(group.units.filter(unit => unitPage(doc, unit)?.segments?.find(s => s.end === unit.end)?.indent).map(unit => unit.start));
  // Let a sentence finish across a page break before its illustration.
  for (let i = 1; i < blocks.length-1; i++) {
    const before = blocks[i-1]!, image = blocks[i]!, next = blocks[i+1]!;
    if (image.kind === 'figure' && image.figure.scanKind === 'figure' && before.kind === 'text' &&
        next.kind === 'text' && before.page !== next.page && /[가-힣]$/.test(before.text) && !numberedTitle(next.text) && !indented.has(next.start)) {
      blocks.splice(i, 2, next, image);
    }
  }
  return blocks;
}

const numberedTitle = (text: string) => /^(?:\d+\.\d|제\d+장|chapter\b)/i.test(text);
