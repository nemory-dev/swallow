import type { SourceSelection, SourceQuestionInput, SourceQuestionNote, StudyDocument, WebSearchEvidence } from '../shared/types.js';
import { validateAIResultIdentity } from '../shared/ai-identity.js';
import { PublicError } from '../shared/public-errors.js';

export const MAX_SOURCE_QUESTION_NOTES = 200;
export const MAX_SOURCE_SELECTION = 6000;
export const MAX_SOURCE_QUESTION = 1500;
export const MAX_SOURCE_ANSWER = 12000;
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PublicError('public.sourceQuestionInvalid');
  return value as Record<string, unknown>;
}
function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new PublicError('public.sourceQuestionInvalid');
  return value;
}
export function validateSourceSelection(value: unknown, doc: StudyDocument): SourceSelection {
  const raw = object(value), unit = doc.units.find(item => item.id === raw.unitId);
  if (raw.documentId !== doc.id || !unit || !Number.isSafeInteger(raw.start) || !Number.isSafeInteger(raw.end)
    || Number(raw.start) < unit.start || Number(raw.start) >= unit.end || Number(raw.end) <= Number(raw.start) || Number(raw.end) > doc.source.length
    || typeof raw.quote !== 'string' || !raw.quote.trim() || raw.quote.length > MAX_SOURCE_SELECTION
    || doc.source.slice(Number(raw.start), Number(raw.end)) !== raw.quote) throw new PublicError('public.sourceSelectionInvalid');
  return { documentId: doc.id, unitId: unit.id, start: Number(raw.start), end: Number(raw.end), quote: raw.quote,
    ...(raw.context !== undefined && doc.pdf ? { context: text(raw.context, 2000) } : {}) };
}
export function validateSourceQuestionInput(value: unknown, doc: StudyDocument): SourceQuestionInput {
  const raw = object(value);
  if (raw.webSearch !== undefined && typeof raw.webSearch !== 'boolean') throw new PublicError('public.sourceQuestionInvalid');
  const selection = validateSourceSelection(raw, doc);
  const offset = raw.imageOffset;
  if (offset !== undefined && (!doc.pdf || raw.webSearch || !Number.isSafeInteger(offset) ||
      Number(offset) < selection.start || Number(offset) >= selection.end)) throw new PublicError('public.sourceQuestionInvalid');
  return { ...selection, ...(offset !== undefined ? { imageOffset: Number(offset) } : {}), question: text(raw.question, MAX_SOURCE_QUESTION), ...(raw.webSearch === undefined ? {} : { webSearch: raw.webSearch as boolean }) };
}
export function questionSourceUrl(value: unknown): string {
  const raw = text(value, 4096);
  let url: URL;
  try { url = new URL(raw); } catch { throw new PublicError('public.sourceQuestionInvalid'); }
  if (!['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password || /[\x00-\x20\x7f]/.test(raw)) throw new PublicError('public.sourceQuestionInvalid');
  return url.href;
}
export function validateWebSearchEvidence(value: unknown, answer: string): WebSearchEvidence {
  const raw = object(value);
  if (typeof raw.searched !== 'boolean' || !Array.isArray(raw.citations) || raw.citations.length > 100
    || (raw.searched ? raw.citations.length === 0 : raw.citations.length !== 0)) throw new PublicError('public.questionSearchFailed');
  let previousStart = 0;
  const citations = raw.citations.map(value => {
    const item = object(value), start = Number(item.start), end = Number(item.end);
    if (!Number.isSafeInteger(item.start) || !Number.isSafeInteger(item.end) || start < previousStart || end < start || end > answer.length) throw new PublicError('public.questionSearchFailed');
    previousStart = start;
    return { start, end, title: text(item.title, 500), url: questionSourceUrl(item.url) };
  });
  return { searched: raw.searched, citations };
}
export function validateSourceQuestionNote(value: unknown, doc: StudyDocument): SourceQuestionNote {
  const raw = object(value);
  if (typeof raw.createdAt !== 'string' || !Number.isFinite(Date.parse(raw.createdAt))) throw new PublicError('public.sourceQuestionInvalid');
  const answer = text(raw.answer, MAX_SOURCE_ANSWER);
  if ((raw.webSearch === true) !== (raw.search !== undefined)) throw new PublicError('public.sourceQuestionInvalid');
  return { ...validateSourceQuestionInput(raw, doc), id: text(raw.id, 200), answer,
    model: text(raw.model, 200), identity: validateAIResultIdentity(raw.identity), createdAt: raw.createdAt,
    ...(raw.search === undefined ? {} : { search: validateWebSearchEvidence(raw.search, answer) }) };
}
export function validateSourceQuestionNotes(value: unknown, doc: StudyDocument): SourceQuestionNote[] {
  if (!Array.isArray(value) || value.length > MAX_SOURCE_QUESTION_NOTES) throw new PublicError('public.sourceQuestionLimit');
  const notes = value.map(item => validateSourceQuestionNote(item, doc));
  if (new Set(notes.map(note => note.id)).size !== notes.length) throw new PublicError('public.sourceQuestionInvalid');
  return notes;
}
