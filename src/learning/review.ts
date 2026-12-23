import type { Translator } from '../shared/i18n.js';
import type { DueReview, ReadingUnit, ReviewPrompt, StudyDocument, StudyNote } from '../shared/types.js';
import { unitPage } from './pdf.js';
import { readingPassages } from './reading.js';
import { studyQuestion } from './session.js';

const defaults = new Set([studyQuestion({ responseLanguage: 'ko' }), studyQuestion({ responseLanguage: 'en' })]);

// Only the selected question crosses the catalog boundary. Never derive a prompt from an answer or excerpt.
export function reviewPrompt({ reviewQuestion, question, responseLanguage }: {
  reviewQuestion?: unknown; question: unknown; responseLanguage?: unknown;
}): ReviewPrompt {
  if (typeof reviewQuestion === 'string' && reviewQuestion.trim()) return { kind: 'personal', text: reviewQuestion };
  if (typeof question === 'string' && question.trim() && !defaults.has(question)) {
    return { kind: 'original', text: question, language: responseLanguage === 'en' ? 'en' : 'ko' };
  }
  return { kind: 'default' };
}

// A chunk's stored section can be its first heading even when that heading comes AFTER the passage.
// Index explicit, single-line headings once and use the same UTF-16 offsets and split rules as study.
export function reviewSections(source: string, version: 1 | 2) {
  const headings: { offset: number; title: string }[] = [];
  let fence = '';
  // A comment inside a fenced code block must never become a review hint.
  for (const match of source.matchAll(/^(?: {0,3}(`{3,}|~{3,})(.*)|#{1,6}[ \t]+(.+))$/gm)) {
    const [, marker, suffix, title] = match;
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence) && !suffix?.trim()) fence = '';
    } else if (!fence && title?.trim()) {
      headings.push({ offset: match.index, title: title.trim().slice(0, 160) });
    }
  }
  const starts = new Map<number, number[]>();
  return (start: number, end: number, passage: number) => {
    if (!headings.length) return undefined;
    let offsets = starts.get(start);
    if (!offsets) {
      let offset = start;
      offsets = readingPassages(source.slice(start, end), version).map(text => {
        const first = offset + text.search(/\S/);
        offset += text.length;
        return first;
      });
      starts.set(start, offsets);
    }
    const offset = offsets[passage];
    if (offset === undefined) return undefined;
    let low = 0, high = headings.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (headings[mid]!.offset <= offset) low = mid + 1;
      else high = mid;
    }
    return headings[low - 1]?.title;
  };
}

export function reviewLocator(doc: StudyDocument) {
  const positions = new Map(doc.units.map((unit, position) => [unit.id, position]));
  let section: ReturnType<typeof reviewSections> | undefined;
  return (entry: StudyNote | ReadingUnit): Omit<DueReview, 'reviewAt'> => {
    const note = 'source' in entry ? entry : undefined;
    const unitId = note?.source.unitId ?? entry.id;
    const position = positions.get(unitId) ?? -1;
    const unit = doc.units[position];
    const page = note ? note.page : unit && unitPage(doc, unit)?.page;
    let heading: string | undefined;
    if (unit && !page && unit.section !== '본문') {
      section ??= reviewSections(doc.source, doc.passageVersion ?? 1);
      heading = section(unit.start, unit.end, note?.passageIndex ?? 0);
    }
    return { documentId: doc.id, unitId, position, page, section: heading,
      ...(note && { noteId: note.id, passageIndex: note.passageIndex, prompt: reviewPrompt(note) }) };
  };
}

export function reviewDisplay(item: Pick<DueReview, 'position' | 'passageIndex' | 'section' | 'page' | 'prompt'>,
  title: string, t: Translator) {
  const { passageIndex, position, prompt, page } = item;
  const section = item.section?.trim();
  const heading = page ? t('pdf.page', { page }) : section && section !== '본문' && section !== title ? section : '';
  if (passageIndex === undefined) {
    return { question: title, lang: '', detail: [t('study.legacy'), t('study.readingPassage', { index: position + 1 }), heading].filter(Boolean).join(' · ') };
  }
  const location = t('ux.itemLocation', { index: position + 1, count: passageIndex + 1 });
  if (prompt && prompt.kind !== 'default') {
    return { question: prompt.text, lang: prompt.kind === 'original' ? prompt.language : '',
      detail: [location, heading, title].filter(Boolean).join(' · ') };
  }
  const topic = heading || title;
  const question = page ? t('review.onPage', { location, page })
    : topic ? t('review.onTopic', { location, topic }) : t('review.atLocation', { location });
  return { question, lang: undefined, detail: heading ? title : '' };
}
