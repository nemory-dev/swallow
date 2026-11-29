/** Whitespace differs in rendered DOM. Keep canonical source offsets and reject ambiguous matches. */
export function locateSourceSelection(source: string, selected: string, start: number, end: number): { start: number; end: number; quote: string } | null {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > source.length || end <= start) return null;
  const needle = selected.replace(/\s+/g, ' ').trim();
  if (!needle || needle.length > 6000) return null;
  let normalized = '';
  const offsets: number[] = [];
  for (let i = start; i < end; i++) {
    const char = source[i]!;
    if (/\s/.test(char)) {
      if (!normalized.endsWith(' ')) { normalized += ' '; offsets.push(i); }
    } else { normalized += char; offsets.push(i); }
  }
  const found = normalized.indexOf(needle);
  if (found < 0 || normalized.indexOf(needle, found + 1) >= 0) return null;
  const from = offsets[found]!, to = offsets[found + needle.length - 1]! + 1;
  const quote = source.slice(from, to);
  return quote.length <= 6000 ? { start: from, end: to, quote } : null;
}
