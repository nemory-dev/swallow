import { createContext, Fragment, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { PdfFigure, AppState, SourceQuestionNote, SourceSelection, StudyDocument, SwallowBridge } from '../shared/types.js';
import { explanationProvider, questionImage } from '../shared/ai.js';
import { useLanguage } from './LanguageContext.js';
import { useWorkspace, PanelDivider } from './WorkspaceLayout.js';
import { locateSourceSelection } from './source-selection.js';
import { validateSourceSelection } from '../learning/source-question.js';
import { InlineFigure } from './PdfFigure.js';
import { NoteExcerpt } from './PdfStudyText.js';
import './source-questions.css';

type Capture = (root: HTMLElement, start: number, end: number, open?: boolean) => boolean;
const Context = createContext<{ candidate?: SourceSelection | null; capture: Capture; select: () => void; selectRange: ((start: number, end: number, context?: string, figure?: PdfFigure) => void) | null; selectingDisabled: boolean; available: boolean; active: boolean; setActive: (value: boolean) => void; panel: ReactNode }>({ capture: () => false, select: () => {}, selectRange: null, selectingDisabled: false, available: false, active: false, setActive: () => {}, panel: null });
export const useSourceQuestions = () => useContext(Context);

export function SourceQuestionsProvider({ doc, state, bridge, aiAvailable, onOpenSource, children }: {
  doc?: StudyDocument; state: AppState; bridge: SwallowBridge; aiAvailable: boolean; onOpenSource: (note: SourceQuestionNote) => Promise<void>; children: ReactNode;
}) {
  const { t, errorText, formatDate } = useLanguage();
  const { openRight } = useWorkspace();
  const [selection, setSelection] = useState<SourceSelection | null>(null);
  const [figure, setFigure] = useState<PdfFigure>();
  const [approved, setApproved] = useState(false);
  const [textOnly, setTextOnly] = useState(false);
  const [candidate, setCandidate] = useState<SourceSelection | null>(null);
  const [question, setQuestion] = useState('');
  const [active, setActive] = useState(false);
  const [keep, setKeep] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [result, setResult] = useState<SourceQuestionNote | null>(null);
  const [pending, setPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const alive = useRef(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const generation = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; generation.current++; }; }, []);
  useEffect(() => {
    const changed = () => {
      const selected = window.getSelection();
      const element = selected?.anchorNode?.nodeType === Node.ELEMENT_NODE ? selected.anchorNode as Element : selected?.anchorNode?.parentElement;
      if (!selected || selected.isCollapsed || !element?.closest('.source-text, .study-source')) setCandidate(null);
    };
    document.addEventListener('selectionchange', changed); return () => document.removeEventListener('selectionchange', changed);
  }, []);
  const saved = !!result && !!doc?.questionNotes?.some(note => note.id === result.id);
  const canSearch = state.models.some(model => model.slug === state.library.selectedModel && model.providerId === 'chatgpt');
  useEffect(() => { setWebSearch(false); setApproved(false); }, [state.library.selectedModel]);
  const openSelection = (value: SourceSelection, visual?: PdfFigure) => {
    setApproved(false); setTextOnly(false); setFigure(visual);
    setSelection(value); setCandidate(null); setQuestion(''); setResult(null); setError(null); setKeep(false); setWebSearch(false); setActive(true); openRight();
    requestAnimationFrame(() => input.current?.focus());
  };
  const select = () => { if (candidate && !pending && !saving) openSelection(candidate); };
  const selectRange = (start: number, end: number, context?: string, visual?: PdfFigure) => {
    if (!doc || pending || saving) return;
    const unit = doc.units.find(value => value.start <= start && value.end > start);
    try {
      openSelection(validateSourceSelection({ documentId: doc.id, unitId: unit?.id, start, end, quote: doc.source.slice(start, end), context }, doc), visual);
    } catch {
      setError(t('ux.selectionMismatch')); setActive(true); openRight();
    }
  };
  const capture: Capture = (root, start, end, open = false) => {
    if (!doc || pending || saving) return false;
    const selected = window.getSelection();
    if (!selected || selected.isCollapsed || !selected.rangeCount) { setCandidate(null); return false; }
    const range = selected.getRangeAt(0);
    if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return false;
    const element = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE ? range.commonAncestorContainer as Element : range.commonAncestorContainer.parentElement;
    const block = element?.closest<HTMLElement>('[data-source-start]');
    if (block && root.contains(block)) { start = Number(block.dataset.sourceStart); end = Number(block.dataset.sourceEnd); }
    const plain = element?.closest<HTMLElement>('[data-plain-start]');
    let found: { start: number; end: number; quote: string } | null = null;
    if (plain && root.contains(plain) && plain.contains(range.startContainer) && plain.contains(range.endContainer)) {
      const prefix = range.cloneRange(); prefix.selectNodeContents(plain); prefix.setEnd(range.startContainer, range.startOffset);
      const from = Number(plain.dataset.plainStart) + prefix.toString().length;
      const quote = range.toString();
      if (quote.trim() && quote.length <= 6000 && doc.source.slice(from, from + quote.length) === quote) found = { start: from, end: from + quote.length, quote };
    } else found = locateSourceSelection(doc.source, selected.toString(), start, end);
    if (!found) {
      setCandidate(null);
      if (open) { setError(t('ux.selectionMismatch')); setActive(true); openRight(); }
      return false;
    }
    const unit = doc.units.find(unit => unit.start <= found.start && unit.end > found.start);
    if (!unit) return false;
    const value = { documentId: doc.id, unitId: unit.id, ...found };
    setCandidate(value);
    if (open) openSelection(value);
    return true;
  };
  async function save(value: SourceQuestionNote) {
    if (saving) return;
    setSaving(true); setError(null);
    try { await bridge.study({ type: 'save-question-note', documentId: value.documentId, note: value }); }
    catch (cause) { if (alive.current) setError(errorText(cause)); }
    finally { if (alive.current) setSaving(false); }
  }
  const provider = explanationProvider(state.library.selectedModel);
  const image = figure ? questionImage(state.library.selectedModel, approved, webSearch) : 'none';
  async function ask() {
    if (!selection || !question.trim() || lock.current || state.busy || !aiAvailable) return;
    lock.current = true; const attempt = ++generation.current;
    setPending(true); setError(null); setResult(null); setTextOnly(false);
    try {
      const value = await bridge.askSourceQuestion({ ...selection, ...(figure && image !== 'none' ? { imageOffset: figure.offset } : {}), ...(image === 'approved' ? { imageConsent: true } : {}), question: question.trim(), ...(webSearch && canSearch ? { webSearch: true } : {}) });
      if (!alive.current || attempt !== generation.current) return;
      setResult(value); setTextOnly(image === 'local' && value.imageOffset === undefined);
      if (keep) await save(value);
    } catch (cause) { if (alive.current && attempt === generation.current) setError(errorText(cause)); }
    finally { lock.current = false; if (alive.current) { setPending(false); setWebSearch(false); setApproved(false); } }
  }
  async function cancel() {
    generation.current++;
    try { await bridge.cancelRequest(); if (alive.current) setError(t('ux.questionCancelled')); }
    catch (cause) { if (alive.current) setError(errorText(cause)); }
  }
  const notes = doc?.questionNotes ?? [];
  const panel = <section className="source-questions" aria-label={t('ux.questions')}>
    <p className="small-copy">{t('ux.selectionHelp')}</p>
    {selection ? <>
      <details open className="question-selection"><summary>{t('ux.sendingSelection', { count: selection.quote.length })}</summary><blockquote lang=""><NoteExcerpt pdf={!!doc?.pdf} text={selection.quote} />{selection.context && <p className="preserve-text">{selection.context}</p>}</blockquote>
        {figure && doc && <InlineFigure bridge={bridge} id={doc.id} figure={figure} /> }</details>
      <label className="field-label">{t('ux.questionInput')}<textarea ref={input} value={question} maxLength={1500} disabled={pending || saving} onChange={event => { setQuestion(event.target.value); setResult(null); setWebSearch(false); }} /></label>
      {figure && canSearch && <label className="question-keep"><input type="checkbox" checked={approved && !webSearch} disabled={pending || saving || webSearch} onChange={event => setApproved(event.target.checked)} />{t('concept.imageApprove')}</label>}
      <p className="small-copy question-scope">{t(image === 'none' ? 'ux.questionPayload' : 'concept.imagePayload', { provider })}</p>
      <label className="question-keep"><input type="checkbox" checked={webSearch} disabled={pending || saving || !canSearch} onChange={event => setWebSearch(event.target.checked)} />{t('ux.webSearch')}</label>
      <p className="small-copy">{t(canSearch ? 'ux.webSearchHelp' : 'ux.webSearchUnavailable')}</p>
      <label className="question-keep"><input type="checkbox" checked={keep} disabled={pending || saving} onChange={event => setKeep(event.target.checked)} />{t('ux.keepQuestion')}</label>
      <p className="small-copy">{keep ? t('ux.keptHelp') : t('ux.temporaryHelp')}</p>
      <div className="study-actions"><button className="primary-button" disabled={pending || saving || !!state.busy || !aiAvailable || !question.trim()} onClick={() => void ask()}>{t(pending ? 'ux.asking' : 'ux.ask')}</button>{pending && <button className="secondary-button" onClick={() => void cancel()}>{t('study.cancelAi')}</button>}</div>
      {pending && <p role="status" className="small-copy">{t(webSearch ? 'ux.webSearchWaiting' : 'ux.asking')}</p>}
      {!aiAvailable && <p className="small-copy">{t('ux.questionOffline')}</p>}
    </> : <p className="question-empty">{t('ux.selectFirst')}</p>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    {result && <article className="question-result"><h3>{t('ux.answer')}</h3><QuestionAnswer note={result} bridge={bridge} onError={setError} />{textOnly && <p className="small-copy" role="note">{t('concept.imageUnread')}</p>}<p className="small-copy">{t('study.checkAi')} · {result.model}</p><button className="secondary-button" disabled={saved || saving} onClick={() => void save(result)}>{t(saved ? 'ux.questionSaved' : saving ? 'ux.saving' : 'ux.saveQuestion')}</button></article>}
    <h3 className="saved-questions-heading">{t('ux.savedQuestions', { count: notes.length })}</h3>
    {notes.map(note => <details className="saved-question" key={note.id}><summary>{note.question}</summary><p className="small-copy">{t('reading.unit', { index: (doc?.units.findIndex(unit => unit.id === note.unitId) ?? 0) + 1 })} · {formatDate(note.createdAt)}</p><blockquote lang=""><NoteExcerpt pdf={!!doc?.pdf} text={note.quote} />{note.context && <p className="preserve-text">{note.context}</p>}</blockquote><QuestionAnswer note={note} bridge={bridge} onError={setError} /><p className="small-copy">{note.model} · {t('study.checkAi')}</p><button className="text-button" disabled={pending || saving || !!state.busy} onClick={() => { void onOpenSource(note).catch(cause => setError(errorText(cause))); }}>{t('library.openEvidence')}</button>{' · '}<button className="text-button" disabled={pending || saving || !!state.busy} onClick={() => {
      if (!window.confirm(t('ux.deleteQuestionConfirm'))) return;
      setSaving(true); void bridge.study({ type: 'delete-question-note', documentId: note.documentId, noteId: note.id }).catch(cause => setError(errorText(cause))).finally(() => { if (alive.current) setSaving(false); });
    }}>{t('ux.deleteQuestion')}</button></details>)}
  </section>;
  return <Context.Provider value={{ candidate, capture, select, selectRange: doc ? selectRange : null, selectingDisabled: pending || saving, available: !!candidate, active, setActive, panel }}>{children}</Context.Provider>;
}

function QuestionAnswer({ note, bridge, onError }: { note: SourceQuestionNote; bridge: SwallowBridge; onError: (error: string) => void }) {
  const { t, errorText } = useLanguage();
  let offset = 0;
  const content = note.search?.citations.map((citation, index) => {
    const before = note.answer.slice(offset, Math.max(offset, citation.start)), span = note.answer.slice(Math.max(offset, citation.start), Math.max(offset, citation.end)); offset = Math.max(offset, citation.end);
    return <Fragment key={index}>{before}{/^(?:cite[^]*|\[\d+\])$/.test(span) ? '' : span}<a className="question-citation" href={citation.url} title={citation.url} onClick={event => {
      event.preventDefault(); void bridge.openQuestionSource(citation.url).catch(cause => onError(errorText(cause)));
    }}> [{index + 1}] {citation.title}</a></Fragment>;
  });
  return <>{note.imageOffset !== undefined && <p className="small-copy">{t('concept.imageUsed')}</p>}{note.search && <p className="small-copy">{t(note.search.searched ? 'ux.webSearchUsed' : 'ux.webSearchUnused')}</p>}<p className="preserve-text" lang={note.identity.responseLanguage}>{content}{note.answer.slice(offset)}</p>{note.search?.searched && <p className="small-copy">{t('ux.webSearchPrivacy')}</p>}</>;
}

export function AuxiliaryPanel({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  const { mode, closeRight } = useWorkspace();
  const { active, setActive, panel } = useSourceQuestions();
  useEffect(() => { setActive(false); }, [mode, setActive]);
  return <><PanelDivider side="right" /><aside id="auxiliary-panel" className="auxiliary-pane" aria-label={t('ux.toolsRegion')}>
    <div className="auxiliary-heading"><div className="auxiliary-tabs"><button aria-pressed={!active} onClick={() => setActive(false)}>{t(mode === 'translate' ? 'ux.translate' : 'ux.studyTools')}</button><button aria-pressed={active} onClick={() => setActive(true)}>{t('ux.questions')}</button></div><button className="icon-button" aria-label={t('ux.closeTools')} onClick={closeRight}>×</button></div>
    <div hidden={active}>{children}</div><div hidden={!active}>{panel}</div>
  </aside></>;
}
