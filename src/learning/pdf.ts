import type { PdfPage, PdfSource, ReadingUnit, StudyDocument } from '../shared/types.js';
import { studyPage, tableCells } from './pdf-study.js';
import { splitSource, MAX_SOURCE_LENGTH } from './document.js';

export const MAX_PDF_BYTES = 256_000_000;
export const MAX_PDF_PAGES = 600;
export function pdfSource(extracted: { text: string; method: PdfPage['method'] }[], structure?: unknown): { source: string; pages: PdfPage[] } {
  if (!extracted.length || extracted.length > MAX_PDF_PAGES) throw new Error('PDF는 1~600쪽까지 지원합니다.');
  let source = '', section = '';
  const layouts = Array.isArray(structure) && structure.length === extracted.length ? structure : [];
  const pages = extracted.map((value, index) => {
    const start = source.length;
    const study = value.method === 'text' && studyPage(layouts[index], section, start);
    if (study) {
      source += study.source;
      section = study.section;
      return { page: index + 1, start, end: source.length, method: value.method, segments: study.segments };
    }
    section = '';
    source += `# PDF ${index + 1}쪽\n\n${value.text.trim() || '[추출된 텍스트 없음: 원본 페이지의 그림을 확인하세요.]'}\n\n`;
    return { page: index + 1, start, end: source.length, method: value.method };
  });
  if (source.length > MAX_SOURCE_LENGTH && layouts.length) return pdfSource(extracted);
  if (source.length > MAX_SOURCE_LENGTH) throw new Error('PDF 추출 원문은 100만 자 이내여야 합니다. PDF를 나누어 가져오세요.');
  return { source, pages };
}
export function validatePdf(value: unknown, source: string): PdfSource {
  if (!value || typeof value !== 'object') throw new Error('PDF 정보가 잘못되었습니다.');
  const pdf = value as PdfSource;
  if (typeof pdf.assetId !== 'string' || !/^[a-f0-9]{64}$/.test(pdf.assetId) || !Array.isArray(pdf.pages) || !pdf.pages.length || pdf.pages.length > MAX_PDF_PAGES) throw new Error('PDF 원본 정보가 잘못되었습니다.');
  let end = 0;
  for (const [index, page] of pdf.pages.entries()) {
    if (!page || page.page !== index + 1 || page.start !== end || !Number.isInteger(page.end) || page.end <= end || page.end > source.length ||
      !['text', 'ocr', 'empty'].includes(page.method) || (page.note !== undefined && (typeof page.note !== 'string' || page.note.length > 3000))) throw new Error('PDF 페이지 위치나 메모가 잘못되었습니다.');
    if (page.scan !== undefined && (page.scan !== true || page.method === 'text' || !page.segments)) throw new Error('PDF 페이지 위치나 메모가 잘못되었습니다.');
    if (page.segments !== undefined) {
      if ((!page.scan && page.method !== 'text') || !Array.isArray(page.segments) || !page.segments.length) throw new Error('PDF 학습 구간이 잘못되었습니다.');
      let cursor = page.start;
      for (const segment of page.segments) {
        if (!segment || !Number.isSafeInteger(segment.end) || segment.end <= cursor || segment.end > page.end || segment.end - cursor > 420 || !source.slice(cursor, segment.end).endsWith('\n\n') ||
          typeof segment.section !== 'string' || segment.section.length > 160 || !source.slice(cursor, segment.end).trim() ||
          (segment.indent !== undefined && (segment.indent !== true || !page.scan)) ||
          (segment.table !== undefined && (segment.table !== true || !tableCells(source.slice(cursor, segment.end))))) throw new Error('PDF 학습 구간이 잘못되었습니다.');
        if (segment.region !== undefined) {
          const r = segment.region;
          if (!page.scan || !r || !['figure','formula','code','table','uncertain'].includes(r.kind) ||
            !Number.isFinite(r.top) || !Number.isFinite(r.bottom) || r.top < 0 || r.bottom > 1 || r.top >= r.bottom ||
            ![r.left ?? 0, r.right ?? 1].every(v => Number.isFinite(v) && v >= 0 && v <= 1) || (r.left ?? 0) >= (r.right ?? 1)) throw new Error('PDF 학습 구간이 잘못되었습니다.');
        }
        cursor = segment.end;
      }
      if (cursor !== page.end) throw new Error('PDF 학습 구간이 잘못되었습니다.');
    }
    end = page.end;
  }
  if (end !== source.length) throw new Error('PDF 페이지가 원문과 다릅니다.');
  return pdf;
}
export function splitPdfSource(source: string, pages: PdfPage[]): ReadingUnit[] {
  return pages.flatMap(page => page.segments ? page.segments.map((segment, i, segments) => {
    const start = segments[i - 1]?.end ?? page.start;
    return { start, end: segment.end, text: source.slice(start, segment.end), section: segment.section || `PDF ${page.page}쪽` };
  }) : splitSource(source.slice(page.start, page.end)).map(unit => ({ ...unit, start: page.start + unit.start, end: page.start + unit.end, section: `PDF ${page.page}쪽` })))
    .map(({ start, end, text, section }, index) => ({ id: `unit-${index}`, start, end, text, section }));
}
export function unitPage(doc: StudyDocument, unit: ReadingUnit): PdfPage | undefined {
  return doc.pdf?.pages.find(page => unit.start >= page.start && unit.end <= page.end);
}

// Only choose a starting position. Old notes and answers keep their original offsets.
export function pdfResumePosition(doc: StudyDocument, page: number, passage: string) {
  const tokens = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu));
  const terms = tokens(passage);
  let best = 0, score = -1;
  doc.units.forEach((unit, index) => {
    if (unitPage(doc, unit)?.page !== page) return;
    const overlap = [...tokens(unit.text)].filter(word => terms.has(word)).length;
    if (overlap > score) { score = overlap; best = index; }
  });
  return best;
}
