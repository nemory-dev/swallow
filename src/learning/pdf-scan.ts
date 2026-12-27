import type { PdfPage, PdfSegment, ScanRegion, StudyDocument, PdfFigure } from '../shared/types.js';
import { pdfSource } from './pdf.js';
import { studyPage } from './pdf-study.js';

type Line = { text: string; x: number; y: number; w: number; h: number; confidence: number };
export type ScanPage = { method: PdfPage['method']; text: string; lines?: Line[]; ink?: number[] };

export function validScan(value: unknown): value is ScanPage {
  const p = value as ScanPage;
  return !!p && typeof p.text === 'string' && p.text.length <= 1_000_000 &&
    ['ocr', 'text', 'empty'].includes(p.method) &&
    (p.ink === undefined || (Array.isArray(p.ink) && p.ink.length === 800 &&
      p.ink.every(n => Number.isInteger(n) && n >= 0 && n <= 480))) &&
    (p.method === 'text' ? p.lines === undefined :
      Array.isArray(p.lines) && p.lines.length <= 5000 && p.lines.every(l => !!l &&
        typeof l.text === 'string' && l.text.length <= 10000 &&
        [l.x,l.y,l.w,l.h,l.confidence].every(v => Number.isFinite(v) && v >= -0.01 && v <= 1.01)) &&
      p.lines.map(l => l.text).join('\n') === p.text);
}

type Row = { top: number; bottom: number; cells: Line[]; text: string };
type Part = { text: string; heading?: boolean; region?: ScanRegion; table?: true };
const caption = /^(?:그림|표|식|Figure|Table)\s*\d+\s*[-.]\s*\d+/i;
const numbered = /^(?:(?:\d{1,2}|[A-H](?=\.))(?:\.\d{1,2}){1,3}\s+(?:\d+\s*)?[가-힣A-Za-z]|제\s*\d+\s*[장부편]|chapter\s*\d+)/i;
const code = /^(?:[>]{2,}|(?:de[ft]|class|for|return|import|from|print|if|while|elif|else)\b|[#@]|\[[\d.,\s]+)|\b(?:np|plt|self)\.|[a-z_]\w*\s*=\s*[\w[(]|^def\w*\s*[\w.]*\(|__\w|^\w+(?:\.\w+)+\(/i;
const listing = /^>{2,}|\.(?:py|js|ts|sh|txt|json)$/i;
const formula = /[∂∑√∇∏∫∞≈×÷]|(?:^|\s)[a-z]\s*[=+*/]|^.{0,4}식\s*\d+\.\d+/i;
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const center = (l: Line) => l.x + l.w / 2;

// A row can have many OCR observations. Sort them geometrically, independent of
// the recognition order. Do not let a tall label swallow several lines of text.
function scanRows(lines: Line[]) {
  const rows: Row[] = [];
  for (const line of [...lines].sort((a,b) => a.y - b.y)) {
    if (!line.text.trim()) continue;
    const prev = rows.at(-1);
    if (prev && line.y - prev.top < Math.min(.012, line.h * .65)) {
      prev.cells.push(line);
      prev.bottom = Math.max(prev.bottom, line.y + line.h);
    } else rows.push({ top: line.y, bottom: line.y + line.h, cells: [line], text: '' });
  }
  for (const row of rows) row.text = clean(row.cells.sort((a,b) => a.x - b.x).map(l => l.text).join(' '));
  return rows.filter(r => !(r.top >= .90 && r.text.length < 85 && (/\d/.test(r.text) || r.cells[0]!.h < .018)));
}

// A partially recognized numeric table must never shift the surviving cells
// left. Require a stable grid and retain the original crop for verification.
function grid(rows: Row[]) {
  const full = rows.reduce((a,b) => a.cells.length >= b.cells.length ? a : b);
  const width = full.cells.length;
  if (width < 2 || width > 16 || rows.length < 3 || rows.filter(r => r.cells.length === width).length < 2) return;
  const axis = full.cells.map(center);
  const out: string[][] = [];
  for (const row of rows) {
    const values = Array<string>(width).fill('');
    for (const cell of row.cells) {
      const distances = axis.map(x => Math.abs(x - center(cell)));
      const nearest = Math.min(...distances), index = distances.indexOf(nearest);
      if (values[index] || nearest > Math.min(.06, .32/width)) return;
      values[index] = clean(cell.text);
    }
    out.push(values.map(v => v || '?'));
  }
  const result = out.map(r => r.join('\t')).join('\n');
  return result.length <= 418 && !out[0]!.includes('?') ? result : undefined;
}

// Short lines (box endings, lists, headings) look like labels. They are text when the
// page has no ink outside those lines, so nothing drawn is lost by reading them.
function plainText(rows: Row[], ink: number[], top: number, bottom: number) {
  if (!rows.length || !rows.every(r => r.cells.length === 1 && /[가-힣]{2}/.test(r.text) && !caption.test(r.text) && !code.test(r.text) && !formula.test(r.text))) return false;
  let drawn = 0;
  for (let i = Math.ceil((top + .006) * 800); i < Math.floor((bottom - .006) * 800); i++) {
    if (ink[i]! > 4 && !rows.some(r => i / 800 > r.top - .005 && i / 800 < r.bottom + .005)) drawn++;
  }
  return drawn <= 2;
}

function parts(page: ScanPage): Part[] {
  const rows = scanRows(page.lines!);
  const result: Part[] = [];
  let media: Row[] = [], prose = '', edge = .035;
  const flush = () => {
    if (prose) result.push({ text: prose });
    prose = '';
  };
  function region(end: number) {
    const top = Math.max(0, Math.min(edge, (media[0]?.top ?? edge) - .004));
    const bottom = Math.min(1, Math.max(end, (media.at(-1)?.bottom ?? 0) + .004));
    const ink = page.ink?.slice(Math.ceil((top+.006)*800), Math.floor((bottom-.006)*800));
    if (!media.length && !(bottom - top > .057 && ink && ink.filter(n => n > 4).length > 9)) return;
    if (bottom <= top) return;
    flush();
    if (ink && plainText(media, page.ink!, top, bottom)) {
      let last: Row | undefined;
      for (const row of media) {
        const line = row.cells[0]!, before = result.at(-1);
        const centered = line.x > .25 && Math.abs(center(line) - .5) < .09 && line.h >= .018 && !/[.!]$/.test(row.text);
        const next = last && row.top - last.bottom < .024 && Math.abs(line.h - last.cells[0]!.h) < .006;
        if (next && before && !/^[•·*\-]/.test(row.text) && !!before.heading === centered && (centered || !/[.!?]$/.test(before.text)))
          before.text += ' ' + row.text;
        else result.push({ text: row.text, ...(centered ? { heading: true } : {}) });
        last = row;
      }
      media = [];
      return;
    }
    const many = media.filter(r => r.cells.length > 1).length;
    const matrix = many >= 2 && media.length && grid(media);
    const label = media.find(r => caption.test(r.text))?.text;
    const kind = matrix || (many >= 3 && media.some(r => r.cells.length >= 4)) ? 'table' :
      media.some(r => code.test(r.text)) ? 'code' :
      media.some(r => formula.test(r.text)) ? 'formula' : 'figure';
    const text = matrix || label?.slice(0, 180) || '[' + ({ code: '코드', formula: '수식', table: '표', figure: '그림' })[kind] + ']';
    result.push({ text, region: { top, bottom, kind }, ...(matrix ? { table: true as const } : {}) });
    media = [];
  }
  const left = Math.min(.22, ...rows.filter(r => r.cells[0]!.w > .57).map(r => r.cells[0]!.x));
  let prev: Row | undefined;
  for (const [i, row] of rows.entries()) {
    const line = row.cells[0]!, s = row.text;
    const gap = row.top - (rows[i-1]?.bottom ?? 0);
    const subtitle = result.at(-1);
    if (subtitle?.heading && !prose && !media.length && line.x > .23 && gap < .024 &&
        row.cells.length === 1 && line.h > .019 && /[가-힣]/.test(s) && subtitle.text.length + s.length < 100) {
      subtitle.text += ' ' + s;
      edge = row.bottom + .002;
      continue;
    }
    const title = s.length < 75 && !(/^[가-힣 ]{2,15}$/.test(s) && rows[i+1]?.cells.length! > 1) && !caption.test(s) && (numbered.test(s) ||
      (row.cells.length === 1 && line.h >= .024 && line.x > .20 && line.w < .60 &&
       gap > .028 && /[가-힣]/.test(s) && !/[.!다]$/.test(s)));
    const short = s.length < 28 && line.w < .42;
    const continuation = prev && gap < .024 && line.x <= left + .035 && /[가-힣]/.test(s);
    // The end of a paragraph may be short, indented or set smaller, but it follows its own line.
    const ending = !!prev && row.cells.length === 1 && gap < .024 && !caption.test(s) && !code.test(s) && !/^[•·]/.test(s) &&
      Math.abs(line.x - prev.cells[0]!.x) < .025 && Math.abs(line.h - prev.cells[0]!.h) < .005 && !/[.!?]$/.test(prose) && /[가-힣]|[a-z]{3}/i.test(s);
    // A long line of program output stays in its listing. Other English lines may be prose.
    const output = media.some(r => listing.test(r.text)) && !/[가-힣]/.test(s) && gap < .012;
    const body = ending || row.cells.length === 1 && !caption.test(s) && !output &&
      (line.h >= .017 || line.w > .56) && line.x < .26 &&
      (!short || continuation || (line.w > .22 && /[가-힣].*[.?!]$/.test(s))) &&
      (/[가-힣]/.test(s) || (s.length > 45 && !code.test(s))) &&
      !(line.w < .55 && code.test(s) && !/[가-힣]{4}/.test(s));
    if (!title && !body) {
      media.push(row);
      prev = undefined;
      continue;
    }
    region(row.top - .002);
    if (title) {
      flush();
      result.push({ text: s, heading: true });
    } else {
      if (gap > .025 || (prev && line.x > left + .014 && /[.!?。죠다요][”"’)]?$/.test(prose))) flush();
      const join = /[가-힣]$/.test(prose) && /^[가-힣][.,?!\s]/.test(s) && /^(?:다|요|죠|고|의|을|를|에|가|는|은|이|로|며|만|서|지)(?:[.!?,]|\s)/.test(s);
      prose += (prose && !join ? ' ' : '') + s;
    }
    prev = row;
    edge = row.bottom + .002;
  }
  region(.90);
  flush();
  if (!result.length) return [{ text: '[원본 확인]', region: { top: 0, bottom: 1, kind: 'uncertain' } }];
  return result;
}

export function scanSource(raw: ScanPage[], layout?: unknown) {
  const normal = pdfSource(raw, Array.isArray(layout) ? layout : undefined);
  let source = '', section = '';
  const pages: PdfPage[] = [];
  for (const [i, page] of raw.entries()) {
    const start = source.length;
    const info = normal.pages[i]!;
    if (!page.lines) {
      source += normal.source.slice(info.start, info.end);
      const segments = info.segments?.map(s => ({ ...s, end: s.end - info.start + start }));
      pages.push({ ...info, start, end: source.length, segments });
      section = segments?.at(-1)?.section ?? '';
      continue;
    }
    const segments: PdfSegment[] = [];
    for (const part of parts(page)) {
      if (part.heading) section = part.text.slice(0, 150);
      const name = section || 'PDF ' + (i+1) + '쪽';
      if (part.region) {
        source += part.text + '\n\n';
        segments.push({ end: source.length, section: name, region: part.region, ...(part.table ? { table: true } : {}) });
      } else {
        const text = studyPage([{ kind: 'text', text: part.text }], name, source.length);
        if (!text) throw new Error('PDF 추출 결과가 잘못되었습니다.');
        source += text.source;
        segments.push(...text.segments);
      }
    }
    pages.push({ page: i+1, start, end: source.length, scan: true, method: page.method, segments });
  }
  if (source.length > 1_000_000) throw new Error('PDF 추출 원문은 100만 자 이내여야 합니다. 파일을 나누어 가져오세요.');
  return { source, pages };
}

export function scanFigures(doc: StudyDocument) {
  const figures: PdfFigure[] = [];
  for (const page of doc.pdf?.pages ?? []) {
    let offset = page.start;
    for (const segment of page.segments ?? []) {
      const r = segment.region;
      if (r) figures.push({ page: page.page, offset, scanKind: r.kind, box: [0, r.top, 1, r.bottom-r.top],
        alt: segment.table ? '표' : doc.source.slice(offset,segment.end).trim() });
      offset = segment.end;
    }
  }
  return figures;
}
