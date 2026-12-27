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
type Part = { text: string; heading?: boolean; region?: ScanRegion; table?: true; indent?: true };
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

/** `limit` is where the text stops on the drawing's side, ignoring short paragraph endings. */
type Column = { side: 'left' | 'right'; lines: Line[]; top: number; bottom: number; limit: number; inked: boolean };
const right = (l: Line) => l.x + l.w;
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]!;

// Body text that wraps around a figure keeps the page's type size, line pitch and outer
// margin, and continues from a full line directly above or below. Labels do not.
function sideColumns({ lines = [], ink }: ScanPage): Column[] {
  // Ink between the lines of text can only come from something beside them.
  const inked = (group: Line[]) => {
    const strips = group.slice(1).map((l, i) => ink?.slice(Math.ceil((group[i]!.y + group[i]!.h + .003) * 800), Math.max(0, Math.floor((l.y - .003) * 800))) ?? []).flat();
    return strips.filter(n => n > 4).length > Math.max(2, strips.length * .2);
  };
  // One printed line may arrive as several observations.
  const joined: Line[] = [];
  for (const row of scanRows(lines)) {
    let last: Line | undefined;
    for (const cell of row.cells) {
      if (last && cell.x - right(last) < .015 && Math.abs(cell.y - last.y) < .008) {
        const y = Math.min(last.y, cell.y);
        last.text += ' ' + cell.text; last.h = Math.max(last.y + last.h, cell.y + cell.h) - y; last.y = y; last.w = right(cell) - last.x;
      } else joined.push(last = { ...cell });
    }
  }
  const wide = joined.filter(l => l.w > .57 && /[가-힣]{2}/.test(l.text) && !code.test(l.text));
  if (wide.length < 2) return [];
  const margin = middle(wide.map(l => l.x)), edge = middle(wide.map(right)), height = middle(wide.map(l => l.h));
  const steps = wide.slice(1).map((l, i) => l.y - wide[i]!.y).filter(d => d > height && d < height * 2.4);
  const pitch = steps.length ? middle(steps) : height * 1.55;
  const follows = (a: Line, b: Line) => { const d = b.y - a.y; return d > pitch * .7 && d < pitch * 1.4; };
  // A slightly tilted line measures taller than it is.
  const plain = joined.filter(l => l.w <= .57 && l.h > height - .008 && l.h < height + .013 && /[가-힣]{2}|[가-힣][.?!]$/.test(l.text) &&
    !caption.test(l.text) && !numbered.test(l.text) && !formula.test(l.text) && !/^[•·#>]/.test(l.text));
  const found: Column[] = [];
  for (const side of ['right', 'left'] as const) {
    const full = (l: Line) => l.w > .13 && Math.abs(side === 'right' ? right(l) - edge : l.x - margin) < .035;
    const groups: Line[][] = [];
    for (const l of plain) {
      const group = groups.at(-1), last = group?.at(-1);
      const joins = last && follows(last, l);
      // A paragraph may end early, but still starts where its neighbours do.
      const ending = joins && Math.abs(l.x - last.x) < (side === 'right' ? .1 : .035) && /[.?!]$/.test(l.text);
      if (!(full(l) || ending) || (side === 'right' ? l.x < margin + .08 : right(l) > edge - .06)) continue;
      if (joins) group!.push(l); else groups.push([l]);
    }
    for (const group of groups) {
      const first = group[0]!, last = group.at(-1)!;
      if (group.length < 3 || group.filter(full).length < 2 || group.filter(l => l.text.length >= 9).length * 2 < group.length) continue;
      const opensPage = group.filter(full).length > 3 && ![...wide, ...plain].some(l => l.y < first.y - .01);
      if (!opensPage && !wide.some(l => follows(l, first) || follows(last, l))) continue;
      const running = group.filter(l => !/[.?!]$/.test(l.text));
      const limit = side === 'right' ? Math.max(...group.map(l => l.x)) : Math.min(...(running.length ? running : group).map(right));
      const top = first.y, bottom = last.y + last.h, drawing = inked(group);
      // Short lines at the left margin are ordinary paragraphs unless something stands beside them.
      if (side === 'left' && !drawing && !joined.some(l => l.x > limit - .01 && l.y > top - .01 && l.y < bottom)) continue;
      found.push({ side, lines: group, top, bottom, limit, inked: drawing });
    }
  }
  return found.filter((c, i) => !found.slice(0, i).some(o => o.top < c.bottom && c.top < o.bottom)).sort((a, b) => a.top - b.top);
}

function parts(page: ScanPage): Part[] {
  const columns = sideColumns(page);
  const beside = (l: Line) => columns.some(c => c.lines.some(o => l.x > o.x - .002 && right(l) < right(o) + .002 && l.y > o.y - .002 && l.y + l.h < o.y + o.h + .002));
  const rows = scanRows(page.lines!.filter(l => !beside(l)));
  const result: Part[] = [];
  let media: Row[] = [], prose = '', edge = .035;
  // A figure beside running text waits until the paragraph around it ends.
  let waiting: Part[] = [];
  let indent: true | undefined;
  const flush = () => {
    if (prose) result.push({ text: prose, ...(indent ? { indent } : {}) });
    prose = ''; indent = undefined;
    result.push(...waiting); waiting = [];
  };
  const join = (s: string) => {
    const tail = /[가-힣]$/.test(prose) && /^[가-힣][.,?!\s]/.test(s) && /^(?:다|요|죠|고|의|을|를|에|가|는|은|이|로|며|만|서|지)(?:[.!?,]|\s)/.test(s);
    prose += (prose && !tail ? ' ' : '') + s;
  };
  // Emits the text of a column, then the drawing on its other side. Returns the rows it used.
  function column(c: Column, from: number) {
    const across = (l: Line) => c.side === 'right' ? right(l) < c.limit + .01 : l.x > c.limit - .01;
    const opposite = (r: Row) => r.cells.every(across);
    const above: Row[] = [];
    while (media.length && media.at(-1)!.top > c.top - .035 && opposite(media.at(-1)!)) above.unshift(media.pop()!);
    region(Math.min(c.top, above[0]?.top ?? 1) - .002);
    // The sentence may go on at the page margin, right under a drawing on the left.
    const goesOn = (r: Row) => r.top >= c.bottom - .004 && r.top - c.bottom < .024 && r.cells.length === 1 && r.cells[0]!.x < left + .01 &&
      Math.abs(r.cells[0]!.h - c.lines.at(-1)!.h) < .005 && /[가-힣]/.test(r.text) && !caption.test(r.text) && !/[.?!]$/.test(c.lines.at(-1)!.text);
    let used = from;
    while (used < rows.length && rows[used]!.top < c.bottom + .035 && !goesOn(rows[used]!) && (rows[used]!.top < c.bottom || opposite(rows[used]!))) used++;
    // The drawing may go on beside a list under the text. Keep it whole, with the list.
    for (let i = used; i < rows.length && !goesOn(rows[i]!) && rows[i]!.cells.every(l => l.w <= .57) && rows[i]!.top - Math.max(c.bottom, rows[i-1]?.bottom ?? 0) < .05; i++) {
      if (rows[i]!.cells.length > 1 && rows[i]!.cells.some(across) && !rows[i]!.cells.every(across)) used = i + 1;
    }
    const labels = [...above, ...rows.slice(from, used)];
    for (const [i, l] of c.lines.entries()) {
      const before = c.lines[i-1];
      const ended = /[.!?。죠다요][”"’)]?$/.test(prose);
      if (before ? ended && (c.side === 'right' ? right(before) < right(l) - .04 : l.x > before.x + .014) : l.y - edge > .025) flush();
      join(clean(l.text));
    }
    const end = Math.min(rows[used]?.top ?? .90, columns[columns.indexOf(c)+1]?.top ?? .90, .90) - .002;
    const limits = [c.top, c.bottom, ...labels.flatMap(r => [r.top, r.bottom])];
    let top = Math.min(...limits) - .004, bottom = Math.max(...limits) + .004;
    const drawn = (a: number, b: number) => {
      const strip = page.ink?.slice(Math.ceil(a * 800), Math.floor(b * 800)) ?? [];
      return strip.filter(n => n > 4).length;
    };
    const figure = labels.length > 0 || c.inked || !page.ink;
    if (figure) {
      // The drawing may reach past the text. Follow its ink, and stop limiting the width when it goes on below.
      const more = end - bottom > .057 && drawn(bottom, end) > 9;
      bottom = Math.min(1, Math.max(bottom, more || end - bottom <= .057 ? end : bottom));
      top = Math.max(0, Math.min(top, edge));
      const limit = c.side === 'right' ? { right: Math.min(1, c.limit - .006) } : { left: Math.max(0, c.limit + .006) };
      const contained = labels.every(opposite) && !more;
      waiting.push({ text: '[그림]', region: { top, bottom, kind: 'figure', ...(contained ? limit : {}) } });
      edge = bottom;
    } else edge = c.bottom + .002;
    prev = { top: c.lines.at(-1)!.y, bottom: c.bottom, cells: [c.lines.at(-1)!], text: c.lines.at(-1)!.text };
    resumed = { row: used, bottom: c.bottom };
    return used;
  }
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
  let next = 0;
  let resumed: { row: number; bottom: number } | undefined; // The first row after a column follows the column's text.
  for (let i = 0; i < rows.length; i++) {
    while (next < columns.length && columns[next]!.top <= rows[i]!.top + .004) i = column(columns[next++]!, i);
    if (i >= rows.length) break;
    const row = rows[i]!;
    const line = row.cells[0]!, s = row.text;
    const gap = row.top - (resumed?.row === i ? resumed.bottom : rows[i-1]?.bottom ?? 0);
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
      if (!prose && line.x > left + .014 && line.x < left + .05 && line.w > .57) indent = true;
      join(s);
    }
    prev = row;
    edge = row.bottom + .002;
  }
  while (next < columns.length) column(columns[next++]!, rows.length);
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
        segments.push(...text.segments.map((s, i) => part.indent && !i ? { ...s, indent: true as const } : s));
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
      if (r) figures.push({ page: page.page, offset, scanKind: r.kind, box: [r.left ?? 0, r.top, (r.right ?? 1) - (r.left ?? 0), r.bottom-r.top],
        alt: segment.table ? '표' : doc.source.slice(offset,segment.end).trim() });
      offset = segment.end;
    }
  }
  return figures;
}
