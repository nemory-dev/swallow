import type { WebBlock, WebTableCell } from '../shared/types.js';
import { maxRichBlocks, maxWebImagesBytes, rasterImageBytes, validateRichBlock, type RichValidationBudget } from './rich-source.js';
export { maxWebImageBytes, maxWebImagesBytes, maxWebImageDataLength } from './rich-source.js';

export const maxWebBlocks = 100;
export const maxWebTableCells = 1000;

export function webSpan(value: number): number {
  return Number.isInteger(value) && value >= 1 ? Math.min(value, 100) : 1;
}

export function webTableSource(caption: string, rows: WebTableCell[][]): string {
  const columns = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const lines = rows.map(row => `| ${row.map(cell => cell.text.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|')).join(' | ')} |`);
  lines.splice(1, 0, `| ${Array.from({ length: columns }, () => '---').join(' | ')} |`);
  return (caption ? caption + '\n\n' : '') + lines.join('\n');
}

export function validateWebBlocks(value: unknown, source: string): WebBlock[] {
  const invalid = () => new Error('저장된 웹 이미지 또는 표 정보가 잘못되었습니다.');
  if (!Array.isArray(value) || value.length > maxWebBlocks + maxRichBlocks) throw invalid();
  let previousEnd = 0, richCount = 0, legacyCount = 0;
  const budget: RichValidationBudget = { nodes: 0, bytes: 0, imageBytes: 0 };
  return value.map(block => {
    if (!block || !Number.isSafeInteger(block.start) || !Number.isSafeInteger(block.end)
      || block.start < previousEnd || block.end <= block.start || block.end > source.length) throw invalid();
    const { start, end } = block;
    const original = source.slice(start, end);
    previousEnd = end;
    if (block.kind === 'rich') {
      if (++richCount > maxRichBlocks) throw invalid();
      return validateRichBlock(block, original, budget);
    }
    if (++legacyCount > maxWebBlocks) throw invalid();
    if (block.kind === 'image') {
      if (typeof block.alt !== 'string' || block.alt.length > 300 || (block.alt || '[Image]') !== original) throw invalid();
      const dataUrl = block.dataUrl;
      if (dataUrl !== undefined) {
        budget.imageBytes += rasterImageBytes(dataUrl);
        if (budget.imageBytes > maxWebImagesBytes) throw invalid();
      }
      return { kind: 'image', start, end, alt: block.alt, ...(dataUrl === undefined ? {} : { dataUrl }) };
    }
    if (block.kind !== 'table' || typeof block.caption !== 'string' || block.caption.length > 1000
      || !Array.isArray(block.rows) || !block.rows.length || block.rows.length > maxWebTableCells) throw invalid();
    let cellCount = 0;
    const rows: WebTableCell[][] = block.rows.map((row: unknown) => {
      if (!Array.isArray(row) || !row.length || row.length > 100 || (cellCount += row.length) > maxWebTableCells) throw invalid();
      return row.map(cell => {
        if (!cell || typeof cell.text !== 'string' || cell.text.length > 8000 || typeof cell.header !== 'boolean'
          || webSpan(cell.colSpan) !== cell.colSpan || webSpan(cell.rowSpan) !== cell.rowSpan) throw invalid();
        return { text: cell.text, header: cell.header, colSpan: cell.colSpan, rowSpan: cell.rowSpan };
      });
    });
    if (webTableSource(block.caption, rows) !== original) throw invalid();
    return { kind: 'table', start, end, caption: block.caption, rows };
  });
}
