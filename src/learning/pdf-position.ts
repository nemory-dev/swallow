/** Fractions of the upright page, measured from its top-left corner. */
export type PdfBox = [x: number, y: number, w: number, h: number];
export type PdfTextItem = [text: string, ...box: PdfBox];

const CHUNK = 16;
// The platform extractor and PDF.js disagree on spacing, line breaks and hyphens.
const letters = (text: string) => [...text.normalize('NFKC').toLowerCase()].filter(char => !/[\s\p{Cc}\p{Cf}\p{Pd}]/u.test(char));

/** Finds the lines that hold a passage. Returns nothing when less than half of it matches. */
export function passageBoxes(items: PdfTextItem[], passage: string, expected: number): PdfBox[] {
  const chars: string[] = [], owners: { item: number; from: number; to: number }[] = [];
  items.forEach(([text], item) => letters(text).forEach((char, i, all) => {
    // Splitting surrogate pairs keeps these entries aligned with string offsets.
    for (const unit of char.split('')) { chars.push(unit); owners.push({ item, from: i / all.length, to: (i + 1) / all.length }); }
  }));
  const target = chars.join(''), wanted = letters(passage).join('');
  if (wanted.length < 4 || !target) return [];
  const size = Math.min(CHUNK, wanted.length), reach = wanted.length * 2 + 400;
  const marked = new Set<number>();
  let cursor: number | undefined;
  for (let i = 0; i + size <= wanted.length;) {
    const chunk = wanted.slice(i, i + size), goal = cursor ?? expected * target.length;
    let best = -1;
    for (let at = target.indexOf(chunk); at >= 0; at = target.indexOf(chunk, at + 1))
      if (best < 0 || Math.abs(at - goal) < Math.abs(best - goal)) best = at;
    if (best < 0 || (cursor !== undefined && Math.abs(best - cursor) > reach)) { i++; continue; }
    let length = size;
    while (i + length < wanted.length && target[best + length] === wanted[i + length]) length++;
    for (let at = best; at < best + length; at++) marked.add(at);
    i += length; cursor = best + length;
  }
  if (marked.size * 2 < wanted.length) return [];
  const parts = new Map<number, [number, number]>();
  for (const at of marked) {
    const { item, from, to } = owners[at]!, part = parts.get(item);
    parts.set(item, part ? [Math.min(part[0], from), Math.max(part[1], to)] : [from, to]);
  }
  const lines: PdfBox[] = [];
  for (const [item, [from, to]] of [...parts].sort((a, b) => a[0] - b[0])) {
    const [, x, y, w, h] = items[item]!;
    // Character widths are not reported, so a partly covered line is cut proportionally.
    const box: PdfBox = w >= h ? [x + w * from, y, w * (to - from), h] : [x, y, w, h];
    const last = lines.at(-1);
    const sameLine = last && Math.abs(last[1] + last[3] / 2 - box[1] - box[3] / 2) < Math.min(last[3], box[3]) / 2 &&
      box[0] >= last[0] && box[0] - last[0] - last[2] < 2 * box[3];
    if (!sameLine) { lines.push(box); continue; }
    const top = Math.min(last[1], box[1]);
    lines[lines.length - 1] = [last[0], top, Math.max(last[0] + last[2], box[0] + box[2]) - last[0], Math.max(last[1] + last[3], box[1] + box[3]) - top];
  }
  return lines;
}
