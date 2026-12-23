import type { PdfSegment } from '../shared/types.js';

const maxText = 418; // Two trailing line breaks fit within the 420-character note contract.
const sentences = new Intl.Segmenter('ko', { granularity: 'sentence' });
type Part = { text: string; section: string; table?: true };

export function tableCells(text: string) {
  const lines = text.replace(/\n+$/, '').split('\n');
  const title = lines[0]?.includes('\t') ? '' : lines.shift() ?? '';
  const rows = lines.map(line => line.split('\t'));
  const width = rows[0]?.length ?? 0;
  if (rows.length < 2 || width < 2 || width > 64 || rows.some(row => row.length !== width || !row.some(Boolean))) return null;
  return { title, rows };
}

// Persist the actual boundaries, so locale/segmenter changes cannot move saved evidence.
export function studyPage(blocks: unknown, previousSection: string, offset: number) {
  if (!Array.isArray(blocks) || !blocks.length || blocks.length > 4000) return null;
  const parts: Part[] = [];
  let section = previousSection, pending = '', paragraph = '';
  function flush() {
    if (paragraph) parts.push({ section, text: paragraph });
    paragraph = '';
  }
  function append(text: string, separator: string) {
    if (paragraph && paragraph.length + separator.length + text.length > maxText) flush();
    paragraph += (paragraph ? separator : '') + text;
  }
  function prose(text: string) {
    if (text.length <= maxText) { append(text, '\n\n'); return; }
    let first = true;
    for (const { segment } of sentences.segment(text)) {
      let rest = segment.trim();
      while (rest.length > maxText) {
        const split = rest.lastIndexOf(' ', maxText);
        let end = split > maxText / 2 ? split : maxText;
        if (/[\uD800-\uDBFF]/.test(rest[end - 1]!)) end--;
        append(rest.slice(0, end), first ? '\n\n' : ' ');
        rest = rest.slice(end).trimStart();
        first = false;
      }
      if (rest) append(rest, first ? '\n\n' : paragraph === section ? '\n' : ' ');
      first = false;
    }
  }
  for (const block of blocks) {
    if (block?.kind === 'heading' || block?.kind === 'text') {
      const text = block.text;
      if (typeof text !== 'string' || !text.trim() || /[\r\n\t]/.test(text)) return null;
      if (block.kind === 'heading') {
        flush();
        section = text.slice(0, 160);
        pending += text + '\n';
      } else {
        prose(pending + text);
        pending = '';
      }
    } else if (block?.kind === 'table') {
      flush();
      const rows: unknown = block.rows;
      if (!Array.isArray(rows) || rows.length < 2 || rows.length > 2000) return null;
      const width = rows[0]?.length;
      if (width < 2 || width > 64 || !rows.every(row => Array.isArray(row) && row.length === width &&
        row.every(cell => typeof cell === 'string' && !/[\t\r\n]/.test(cell)) && row.some(Boolean))) return null;
      // Include the heading and column names in each independent search hit / note / AI input.
      const title = pending.trim().replaceAll('\n', ' · ') || section;
      pending = '';
      const header = (title ? title + '\n' : '') + rows[0].join('\t');
      const body = rows.slice(1).map(row => row.join('\t'));
      for (let i = 0; i < body.length;) {
        const group: string[] = [];
        while (i < body.length && group.length < 5 && [header, ...group, body[i]].join('\n').length <= maxText) {
          group.push(body[i++]!);
        }
        if (!group.length) return null;
        // Avoid a final one-row exercise when the preceding row can travel with it.
        if (i === body.length - 1 && group.length >= 3 && [header, group.at(-1), body[i]].join('\n').length <= maxText) {
          group.pop();
          i--;
        }
        parts.push({ section, text: [header, ...group].join('\n'), table: true });
      }
    } else return null;
  }
  if (pending) prose(pending.trim());
  flush();
  let source = '';
  const segments: PdfSegment[] = parts.map(part => {
    source += part.text + '\n\n';
    return { end: offset + source.length, section: part.section, ...(part.table ? { table: true } : {}) };
  });
  return segments.length ? { source, segments, section } : null;
}
