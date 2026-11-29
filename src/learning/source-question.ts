import type { SourceSelection, SourceQuestionInput, SourceQuestionNote, StudyDocument } from '../shared/types.js';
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
  return { documentId: doc.id, unitId: unit.id, start: Number(raw.start), end: Number(raw.end), quote: raw.quote };
}
export function validateSourceQuestionInput(value: unknown, doc: StudyDocument): SourceQuestionInput {
  const raw = object(value);
  return { ...validateSourceSelection(raw, doc), question: text(raw.question, MAX_SOURCE_QUESTION) };
}
export function validateSourceQuestionNote(value: unknown, doc: StudyDocument): SourceQuestionNote {
  const raw = object(value);
  if (typeof raw.createdAt !== 'string' || !Number.isFinite(Date.parse(raw.createdAt))) throw new PublicError('public.sourceQuestionInvalid');
  return { ...validateSourceQuestionInput(raw, doc), id: text(raw.id, 200), answer: text(raw.answer, MAX_SOURCE_ANSWER),
    model: text(raw.model, 200), identity: validateAIResultIdentity(raw.identity), createdAt: raw.createdAt };
}
export function validateSourceQuestionNotes(value: unknown, doc: StudyDocument): SourceQuestionNote[] {
  if (!Array.isArray(value) || value.length > MAX_SOURCE_QUESTION_NOTES) throw new PublicError('public.sourceQuestionLimit');
  const notes = value.map(item => validateSourceQuestionNote(item, doc));
  if (new Set(notes.map(note => note.id)).size !== notes.length) throw new PublicError('public.sourceQuestionInvalid');
  return notes;
}
