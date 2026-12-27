import { readingConcepts, conceptIndex } from '../learning/pdf-concepts.js';
import { PdfConceptReader } from './PdfConceptReader.js';
import { CardFigure } from './PdfFigure.js';
import { NoteExcerpt, PdfContents } from './PdfStudyText.js';
import { NoteSchedule, PracticeButton, ReviewQuestionEditor, ReviewSummary } from './StudyReview.js';
import { reviewLocator } from '../learning/review.js';
import { useWorkspace } from './WorkspaceLayout.js';
import { AuxiliaryPanel } from './SourceQuestions.js';
import { useLanguage } from './LanguageContext.js';
import type { LibraryScope } from '../shared/types.js';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppState, EvidenceReference, ExplanationStyle, SpeechState, SpeechVoice, StudyAnswerFeedback, StudyDocument, StudyNote, StudySession, StudyWorkspace, SwallowBridge, TermNote, UnfinishedStudy } from '../shared/types.js';
import { readingLocation, studyPassage, studyQuestion, unfinishedStudies } from '../learning/session.js';
import { readingPassages } from '../learning/reading.js';
import { explanationProvider, pdfAIBlocked } from '../shared/ai.js';
import { preferredVoice } from '../learning/speech.js';
import { unitPage } from '../learning/pdf.js';
import { PdfPassageSource, PdfReader } from './PdfReader.js';
import { TermLookup } from './TermLookup.js';
import { SourceExcerpt } from './SourceExcerpt.js';
import { SourceTranslationPanel } from './SourceTranslationPanel.js';
import type { TranslationControls } from './TranslationStatus.js';
import { useUpdatePreparation } from './update-preparation.js';

const DRAFT_KEY = 'swallow.study-drafts.v1';
const readingEndKey = (documentId: string) => 'swallow.reading-end.v1.' + documentId;
const locationKey = (session: StudySession) => `${session.documentId}:${session.sourceHash}:${session.unitId}:${session.passageIndex}`;
const stepKeys = { explain: 'study.step.explain', check: 'study.step.check', note: 'study.step.note', done: 'study.step.done' } as const;
type Drafts = { entries: Record<string, string>; error: string | null; blocked: boolean };
let memoryDrafts: Drafts | undefined;
export function assertStudyDraftsForUpdate(): void {
  if (memoryDrafts?.error || memoryDrafts?.blocked) throw new Error('임시 공부 답변 저장소에 문제가 있습니다. 공부 화면에서 답변을 저장하고 저장 공간·권한을 확인한 뒤 업데이트해 주세요.');
}
export function clearStudyDrafts(documentId: string): void {
  const removeDocument = (entries: Record<string, string>) => Object.fromEntries(
    Object.entries(entries).filter(([key]) => !key.startsWith(`${documentId}:`)));
  if (memoryDrafts) memoryDrafts = { ...memoryDrafts, entries: removeDocument(memoryDrafts.entries) };
  let raw: string | null;
  try {
    localStorage.removeItem(readingEndKey(documentId));
    raw = localStorage.getItem(DRAFT_KEY);
  }
  catch { throw new Error('문서는 삭제했지만 임시 공부 답변 저장소에 접근하지 못해 해당 초안을 지우지 못했습니다. 저장소 권한을 확인해 주세요.'); }
  if (raw === null) return;
  let entries: Record<string, string>;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.values(value).some(item => typeof item !== 'string' || item.length > 10000)) throw new Error();
    entries = value as Record<string, string>;
  } catch { throw new Error('문서는 삭제했지만 임시 공부 답변 저장소가 손상되어 해당 초안을 지우지 못했습니다. 다른 문서의 데이터 보호를 위해 기존 저장소를 보존했습니다.'); }
  const next = removeDocument(entries);
  if (Object.keys(next).length === Object.keys(entries).length) return;
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(next)); }
  catch { throw new Error('문서는 삭제했지만 임시 공부 답변 삭제를 저장하지 못했습니다. 다른 문서의 초안은 보존했습니다. 저장 공간과 브라우저 권한을 확인해 주세요.'); }
}
function loadDrafts(): Drafts {
  if (memoryDrafts) return memoryDrafts;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.values(value).some(item => typeof item !== 'string' || item.length > 10000)) throw new Error();
    memoryDrafts = { entries: value as Record<string, string>, error: null, blocked: false };
    return memoryDrafts;
  } catch { memoryDrafts = { entries: {}, error: '임시 답변을 읽지 못했습니다. 기존 저장소는 보존했습니다. 이동 전에 답변 저장을 눌러 주세요.', blocked: true }; return memoryDrafts; }
}
function AnswerFeedbackContents({ value }: { value: StudyAnswerFeedback }) {
  const { t } = useLanguage();
  return <div className="feedback-content"><h4>{t('study.feedbackTitle')}</h4><p className="small-copy">{t('study.feedbackModel', { model: value.model })}</p><p className="preserve-text" lang={value.result.identity?.responseLanguage ?? 'ko'}>{value.result.assessment}</p>{value.result.missingPoints.length > 0 && <><h4>{t('study.improve')}</h4><ul>{value.result.missingPoints.map((point, index) => <li lang={value.result.identity?.responseLanguage ?? 'ko'} key={index}>{point}</li>)}</ul></>}<p className="feedback-next" lang={value.result.identity?.responseLanguage ?? 'ko'}>{value.result.nextStep}</p>{value.result.visualEvidence?.map((evidence, index) => <div key={index}><strong>{t('pdf.evidencePage', { page: evidence.page })}</strong><p lang={value.result.identity?.responseLanguage ?? 'ko'}>{evidence.description}</p><p className="small-copy">{t('pdf.uncertaintyLabel')} {evidence.uncertainty}</p></div>)}<p className="small-copy">{t('study.checkFeedback')}</p></div>;
}
function NoteContents({ note, open, disabled, doc, bridge }: { note: StudyNote; open: (reference: EvidenceReference) => void; disabled: boolean; doc: StudyDocument; bridge: SwallowBridge }) {
  const { t } = useLanguage();
  const [requestedPage, setRequestedPage] = useState<{ page: number } | null>(null);
  const sourceUnit = doc.units.find(unit => unit.id === note.source.unitId);
  return <div className="note-contents"><CardFigure bridge={bridge} note={note} />{note.selection?.context && <p className="preserve-text">{note.selection.context}</p>}<p className="study-origin">{note.summaryOrigin === 'ai' ? t('study.aiNote') : t('study.sourceNote')}</p>{note.summaryOrigin === 'source' ? <><h4>{t('study.sourceExcerpt')}</h4><NoteExcerpt text={note.sourceExcerpt} page={note.page} /></> : <p className="preserve-text" lang={note.responseLanguage ?? note.guideIdentity?.responseLanguage ?? 'ko'}>{note.summary}</p>}{note.guideModel && <p className="small-copy">{t('study.generatedModel')} · {note.guideModel}</p>}{!!note.evidenceQuotes?.length && <details><summary>{t('study.aiEvidence')}</summary>{note.evidenceQuotes.map((quote, index) => <blockquote lang="" key={index}>{quote}</blockquote>)}</details>}{!!note.visualEvidence?.length && <details><summary>{t('study.visualEvidence')}</summary><p className="small-copy">{t('study.visualEvidenceHelp')}</p>{note.visualEvidence.map((evidence, index) => <div className="visual-evidence" key={index}><strong>{t('pdf.page', { page: evidence.page })}</strong><p lang={note.responseLanguage ?? note.guideIdentity?.responseLanguage ?? 'ko'}>{evidence.description}</p><p className="small-copy">{t('pdf.uncertaintyLabel')} {evidence.uncertainty}</p>{doc.pdf && sourceUnit && <button className="text-button" disabled={disabled} onClick={() => setRequestedPage({ page: evidence.page })}>{t('pdf.openEvidence', { page: evidence.page })}</button>}</div>)}{requestedPage && doc.pdf && sourceUnit && <><PdfReader bridge={bridge} doc={doc} unit={sourceUnit} requestedPage={requestedPage} pending={disabled} /><button className="text-button" onClick={() => setRequestedPage(null)}>{t('pdf.closeEvidence')}</button></>}</details>}<h4>{t('study.question')}</h4><p lang={note.responseLanguage ?? note.guideIdentity?.responseLanguage ?? 'ko'}>{note.question}</p><h4>{t('study.answer')}</h4>{note.unknown && <p>{t('study.unknown')}</p>}{note.userAnswer && <p className="preserve-text" lang="">{note.userAnswer}</p>}{note.answerFeedback && <AnswerFeedbackContents value={note.answerFeedback} />}{note.unresolved.length > 0 && <><h4>{t('study.unresolved')}</h4><ul>{note.unresolved.map((item, index) => <li key={index}>{item}</li>)}</ul></>}
    {!!note.relearning?.length && <details><summary>{t('study.relearningCount', { count: note.relearning.length })}</summary>{note.relearning.map((attempt, index) => <div key={index}><h4>{attempt.question}</h4><p className="preserve-text" lang="">{attempt.answer || t('study.noAnswerUnknown')}</p></div>)}<p className="small-copy">{t('study.relearningLimit')}</p></details>}
    {note.terms.length > 0 && <><h4>{t('study.lookedUpTerms')}</h4><ul className="saved-terms">{note.terms.map((term, index) => <li key={index}><strong>{term.term}</strong> · {term.kind === 'ai' ? t('study.aiExplanation') : term.kind === 'web' ? t('term.webOrigin') : term.kind === 'note' ? t('term.savedOrigin') : t('term.sourceOrigin')}<p className="preserve-text" lang={term.kind === 'ai' || term.kind === 'web' ? term.responseLanguage ?? term.identity?.responseLanguage ?? 'ko' : ''}>{term.explanation}</p>{term.sourceTitle && <p className="small-copy">{t('common.sourceLabel', { name: term.sourceTitle })}</p>}{term.sourceUrl && <p className="source-url">{term.sourceUrl}</p>}{term.quote && <blockquote lang="">{term.quote}</blockquote>}</li>)}</ul></>}
    <details><summary>{t('study.sourceExcerpt')}</summary><NoteExcerpt text={note.sourceExcerpt} page={note.page} /></details><p className="small-copy">{note.title} · {note.page ? `${t('pdf.page', { page: note.page })} · ` : ''}{t('study.noteSource', { index: note.passageIndex + 1, reference: note.source.unitId })}</p><button className="text-button" disabled={disabled} onClick={() => open(note.source)}>{t('library.openEvidence')}</button>
  </div>;
}
type NotesProps = {
  doc: StudyDocument; bridge: SwallowBridge; disabled: boolean; state: AppState;
  open: (reference: EvidenceReference) => void; count: number;
};

export function LongReadingNotes(props: NotesProps) {
  const { t } = useLanguage();
  const [notes, setNotes] = useState<StudyNote[]>();
  const [failed, setFailed] = useState(false);
  const [requested, setRequested] = useState(false);
  useEffect(() => {
    if (!requested) return;
    let live = true;
    void props.bridge.getStudyWorkspace(props.doc.id).then(value => {
      if (live) setNotes(value.notes);
    }).catch(() => { if (live) { setFailed(true); setRequested(false); } });
    return () => { live = false; };
  }, [requested, props.bridge, props.doc.id]);
  const load = () => { setFailed(false); setRequested(true); };
  return <SavedNotes {...props} notes={notes} load={load} error={failed &&
    <p role="alert">{t('ux.reviewLoad')} <button className="text-button" onClick={load}>{t('common.reload')}</button></p>} />;
}

function SavedNotes({ notes, count, state, bridge, doc, disabled, open, noteButton, load, error }: NotesProps & {
  notes?: StudyNote[]; noteButton?: (note: StudyNote) => ReactNode; load?: () => void; error?: ReactNode;
}) {
  const { t } = useLanguage();
  const locate = useMemo(() => reviewLocator(doc), [doc]);
  const [saving, setSaving] = useState(false);
  const dates = new Map(state.dueReviews?.map(item => [item.noteId, item.reviewAt]));
  return <details className="study-notes" onToggle={event => { if (event.currentTarget.open) load?.(); }}>
    <summary>{t('study.savedNotes', { count })}</summary>
    {count > 100 && <p className="small-copy">{t('ux.limited')}</p>}
    {error || (!notes ? <p role="status">{t('study.loadingSaved')}</p> : notes.length ? notes.map(note => {
      const item = locate(note);
      return <div className="saved-row" key={note.id}>
        <details className="saved-note">
          <summary>
            <ReviewSummary item={item} title={note.title} date={note.updatedAt} revisit={note.unknown} />
          </summary>
          <NoteSchedule noteId={note.id} bridge={bridge} reviewAt={dates.get(note.id)} onSaving={setSaving} />
          {noteButton?.(note)}
          <NoteContents note={note} open={open} disabled={disabled} doc={doc} bridge={bridge} />
        </details>
        <PracticeButton note={note} item={item} bridge={bridge} disabled={disabled || saving} />
      </div>;
    }) : <p className="small-copy">{t('study.noNotesHelp')}</p>)}
  </details>;
}

export function StudyFlow({ resumeReading, onImport, bridge, doc, state, translation, pending, aiAvailable, aiDisabledReason, onConnect, onLegacy, onBusyChange, scope, scopeName }: {
  scope: LibraryScope; scopeName: string;
  bridge: SwallowBridge; doc: StudyDocument; state: AppState; pending: boolean; aiAvailable: boolean; aiDisabledReason: string | null;
  translation: TranslationControls;
  resumeReading: boolean; onImport: () => void; onConnect: () => void; onLegacy: (reference?: EvidenceReference, reading?: boolean) => Promise<void>; onBusyChange: (busy: boolean) => void;
}) {
  const { t, formatNumber, errorText, localizeText } = useLanguage();
  const [workspace, setWorkspace] = useState<StudyWorkspace | null>(null);
  const [saved, setSaved] = useState<{ note: StudyNote; updated: boolean } | null>(null);
  const [openedNote, setOpenedNote] = useState<StudyNote | null>(null);
  const openedItem = useMemo(() => openedNote && reviewLocator(doc)(openedNote), [doc, openedNote]);
  const [editingBusy, setEditingBusy] = useState(false);
  const [practice, setPractice] = useState<ReactNode>(null);
  const noteDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (openedNote && !noteDialog.current?.open) noteDialog.current?.showModal();
  }, [openedNote]);
  const noteCount = state.documents?.find(item => item.id === doc.id)?.noteCount ?? workspace?.notes.length ?? 0;
  const [showExplanation, setShowExplanation] = useState(false);
  const [finished, setFinished] = useState(false);
  const [paused, setPaused] = useState(false);
  const [started, setStarted] = useState(resumeReading);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const pane = useRef<HTMLElement>(null);
  const workRef = useRef(false);
  const speechControlLock = useRef(false);
  const live = useRef(true);
  const busyCallback = useRef(onBusyChange); busyCallback.current = onBusyChange;
  const [drafts, setDrafts] = useState(loadDrafts);
  const draftsRef = useRef(drafts); draftsRef.current = drafts;
  const [voices, setVoices] = useState<SpeechVoice[]>([]);
  const [voiceId, setVoiceId] = useState('');
  const [rate, setRate] = useState(1);
  const [speech, setSpeech] = useState<SpeechState>({ status: 'idle', error: null });
  const [retry, setRetry] = useState(0);
  const disabled = pending || working || !!state.busy || loading;
  const navigatingDuringTranslation = state.busy?.kind === 'translation' && state.busy.translationScope === 'document' && state.busy.documentId === doc.id;
  const navigationDisabled = pending || working || loading || (!!state.busy && !navigatingDuringTranslation);
  const answerDisabled = pending || working || loading || (!!state.busy && state.busy.kind !== 'translation');
  const speechControlDisabled = pending || working || loading;
  const session = workspace?.session;
  useEffect(() => {
    pane.current?.scrollTo({ top: 0 });
    setShowExplanation(false);
  }, [session?.unitId, session?.passageIndex, session?.step, started]);
  const key = session ? locationKey(session) : null;
  const endKey = readingEndKey(doc.id);
  function finishReading(value: boolean) {
    try {
      if (value && key) localStorage.setItem(endKey, key);
      else localStorage.removeItem(endKey);
    } catch { setError(t('read.settingsError')); }
    setFinished(value);
    setStarted(!value);
    setSaved(null);
  }
  const answer = key && Object.hasOwn(drafts.entries, key) ? drafts.entries[key]! : session?.answer ?? '';
  const currentFeedback = answer === session?.answer && !session?.unknown ? session?.answerFeedback : undefined;
  const unit = doc.units.find(value => value.id === session?.unitId);
  const passage = session && unit ? studyPassage(doc, session) : '';
  const passages = unit ? readingPassages(unit.text, doc.passageVersion ?? 1) : [];
  const passageStart = (unit?.start ?? 0) + passages.slice(0, session?.passageIndex ?? 0).join('').length;
  const pageInfo = unit ? unitPage(doc, unit) : undefined;
  const page = pageInfo?.page;
  const section = unit?.section === '본문' || (page && unit?.section === `PDF ${page}쪽`) ? '' : unit?.section;
  const { mode } = useWorkspace();
  const concepts = readingConcepts(doc);
  const currentIndex = unit ? conceptIndex(concepts, unit.id) : -1;
  const concept = concepts[currentIndex];
  const conceptPosition = concept && (concept.reference ? t('concept.reference') : t('concept.position', { index: concept.number!, total: concepts.filter(g => !g.reference).length }));
  const hasNextPassage = !!session && !!readingLocation(doc, session, 'next', mode === 'translate');
  const hasPreviousPassage = !!session && !!readingLocation(doc, session, 'previous', mode === 'translate');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const showEnd = !started && !hasNextPassage && (finished || session?.step === 'done');
  useEffect(() => {
    if (started && session?.step === 'check' && mode === 'study') {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [started, session?.step, key, mode]);
  useEffect(() => {
    if (showExplanation || error || drafts.error) {
      pane.current?.querySelector(error || drafts.error ? '[role="alert"]' : '.study-connection')?.scrollIntoView({ block: 'nearest' });
    }
  }, [showExplanation, error, drafts.error]);
  const translationUnit = unit ?? doc.units[doc.position]!;
  const translationText = session && unit ? passage : translationUnit.text;
  const translationStart = session && unit ? passageStart : translationUnit.start;
  useUpdatePreparation(async () => {
    if (loading || !workspace || workRef.current || state.busy) throw new Error('공부를 불러오거나 처리하는 중입니다. 작업을 마친 뒤 업데이트해 주세요.');
    if (draftsRef.current.error || draftsRef.current.blocked) throw new Error('임시 답변 저장소에 문제가 있습니다. 답변을 저장하고 저장 공간·권한을 확인한 뒤 업데이트해 주세요.');
    const draft = key ? draftsRef.current.entries[key] : undefined;
    if (session?.step === 'check' && draft !== undefined && draft !== session.answer) {
      const saved = await bridge.studySession({ type: 'answer', documentId: doc.id, answer: draft, unknown: session.unknown });
      if (live.current) setWorkspace(saved);
    }
  });

  useEffect(() => {
    live.current = true;
    let current = true; setLoading(true);
    void bridge.getStudyWorkspace(doc.id).then(async value => {
      if (!current) return;
      if (!value.session) {
        value = await bridge.studySession({ type: 'start', documentId: doc.id });
        if (current) setStarted(true);
      } else if (value.session.step === 'explain' && !readingLocation(doc, value.session, 'next')) {
        try {
          if (current && localStorage.getItem(endKey) === locationKey(value.session)) setFinished(true);
        } catch { /* An unavailable optional marker must not prevent reading. */ }
      }
      if (current) { setWorkspace(value); setError(null); }
    }).catch(cause => { if (current) setError(errorText(cause)); }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; live.current = false; busyCallback.current(false); };
  }, [bridge, doc.id, doc.sample, retry, pageInfo?.note]);
  useEffect(() => {
    let current = true;
    void bridge.getSpeechVoices().then(value => { if (current) setVoices(value); }).catch(cause => { if (current) setError(errorText(cause)); });
    void bridge.getSpeechState().then(value => { if (current) setSpeech(value); }).catch(cause => { if (current) setError(errorText(cause)); });
    const unsubscribe = bridge.onSpeechState(setSpeech);
    return () => { current = false; unsubscribe(); };
  }, [bridge]);
  useEffect(() => {
    void bridge.controlSpeech('stop').catch(cause => { if (live.current) setError(errorText(cause)); });
    return () => { void bridge.controlSpeech('stop').catch(() => undefined); };
  }, [bridge, doc.id, session?.step, session?.unitId, session?.passageIndex, started]);
  useEffect(() => {
    if (!drafts.error || Object.keys(drafts.entries).length === 0) return;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [drafts.error, answer, session]);

  async function request(operation: () => Promise<void>, allowDocumentTranslation = false): Promise<void> {
    if (workRef.current || pending || (state.busy && !allowDocumentTranslation)) throw new Error('다른 작업을 마친 뒤 다시 시도하세요.');
    workRef.current = true; setWorking(true); busyCallback.current(true); setError(null);
    try { await operation(); }
    catch (cause) { if (live.current) setError(errorText(cause)); throw cause; }
    finally { workRef.current = false; if (live.current) { setWorking(false); busyCallback.current(false); } }
  }
  const run = (operation: () => Promise<void>) => { void request(operation).catch(() => undefined); };
  async function controlSpeech(action: 'pause' | 'resume' | 'stop') {
    if (speechControlLock.current || speechControlDisabled) return;
    speechControlLock.current = true;
    try { await bridge.controlSpeech(action); }
    catch (cause) { if (live.current) setError(errorText(cause)); }
    finally { speechControlLock.current = false; }
  }
  function editAnswer(value: string) {
    if (!key) return;
    let next = { ...draftsRef.current, entries: { ...draftsRef.current.entries, [key]: value } };
    if (!next.blocked) {
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify(next.entries)); next = { ...next, error: null }; }
      catch { next = { ...next, error: '임시 답변 자동 보관에 실패했습니다. 이동 전에 답변 저장을 눌러 주세요.' }; }
    }
    memoryDrafts = next; draftsRef.current = next; setDrafts(next);
  }
  async function saveAnswer(unknown: boolean, advance: boolean) {
    const saved = await bridge.studySession({ type: 'answer', documentId: doc.id, answer, unknown });
    if (live.current) setWorkspace(saved);
    // Retry the entire draft store, preserving other locations before clearing an earlier quota error.
    if (key && Object.hasOwn(draftsRef.current.entries, key)) editAnswer(answer);
    if (advance) { const next = await bridge.studySession({ type: 'step', documentId: doc.id, step: 'note' }); if (live.current) setWorkspace(next); }
  }
  async function feedback() {
    await saveAnswer(false, false);
    const value = await bridge.feedbackStudy(doc.id);
    if (live.current) setWorkspace(value);
  }
  async function relearn() {
    const saved = await bridge.studySession({ type: 'relearn', documentId: doc.id, answer });
    if (live.current) setWorkspace(saved);
  }
  async function changeStep(step: 'explain' | 'check' | 'note') {
    const next = await bridge.studySession({ type: 'step', documentId: doc.id, step });
    if (live.current) {
      setSaved(null);
      setWorkspace(next);
    }
  }
  async function addTerm(term: TermNote) { const value = await bridge.studySession({ type: 'add-term', documentId: doc.id, term }); if (live.current) setWorkspace(value); }
  const openEvidence = (reference: EvidenceReference) => run(() => onLegacy(reference));
  const explain = (style: ExplanationStyle) => run(async () => { const value = await bridge.explainStudy(doc.id, style); if (live.current) setWorkspace(value); });
  const movePassage = (type: 'next' | 'previous') => {
    void request(async () => {
      const value = await bridge.studySession({ type, documentId: doc.id, answer, ...(concept && mode === 'translate' ? { fragment: true } : {}) });
      if (live.current) { setSaved(null); setWorkspace(value); setStarted(true); setFinished(false); }
    }, navigatingDuringTranslation).catch(() => undefined);
  };
  const resumeStudy = (item: UnfinishedStudy) => {
    void request(async () => {
      const value = await bridge.studySession({ type: 'resume', documentId: doc.id, unitId: item.unitId, passageIndex: item.passageIndex, answer });
      if (live.current) { setSaved(null); setPaused(false); setWorkspace(value); setStarted(true); setFinished(false); }
    }, navigatingDuringTranslation).catch(() => undefined);
  };
  function showSaved(value: StudyWorkspace) {
    if (!live.current || !session) return;
    const matches = (note: StudyNote) => !note.selection && note.source.unitId === session.unitId && note.passageIndex === session.passageIndex;
    const note = value.notes.find(matches);
    if (note) setSaved({ note, updated: note.createdAt !== note.updatedAt || !!workspace?.notes.some(matches) });
    setWorkspace(value);
  }
  const completePassage = () => {
    void request(async () => {
      const value = await bridge.completeStudy(doc.id, answer);
      showSaved(value);
    }, navigatingDuringTranslation).catch(() => undefined);
  };
  const nextPassageButton = hasNextPassage ? (
    <button className={mode === 'study' ? 'primary-button' : 'secondary-button'} disabled={navigationDisabled} onClick={() => movePassage('next')}>{t(mode === 'study' ? concept ? 'concept.next' : 'read.next' : 'reading.next')}</button>
  ) : null;
  const previousPassageButton = hasPreviousPassage ? (
    <button className="secondary-button" disabled={navigationDisabled} onClick={() => movePassage('previous')}>{t(concept && mode === 'study' ? 'concept.previous' : 'study.previousPassage')}</button>
  ) : null;
  // A draft that could not be kept on this device must be saved before leaving it.
  const leaveDisabled = navigationDisabled || !!drafts.error;
  const laterButton = hasNextPassage && (
    <button className="secondary-button" disabled={leaveDisabled} onClick={() => movePassage('next')}>{t('read.later')}</button>
  );
  const unfinished = workspace ? unfinishedStudies(doc, workspace) : [];
  const unfinishedList = unfinished.length > 0 && <details className="study-unfinished" open={!started}>
    <summary>{t('read.unfinished', { count: unfinished.length })}</summary>
    <ul>{unfinished.map(item => {
      const index = doc.units.findIndex(value => value.id === item.unitId);
      const place = t('read.at', { index: index + 1, total: doc.units.length }) + ' · ' + t('study.partPosition', {
        index: item.passageIndex + 1, total: readingPassages(doc.units[index]!.text, doc.passageVersion ?? 1).length,
      });
      const label = t(item.step === 'note' ? 'read.preview' : 'read.draft');
      return <li key={`${item.unitId}:${item.passageIndex}`}><span>{place}</span>
        <button className="text-button" aria-label={`${label} · ${place}`} disabled={leaveDisabled} onClick={() => resumeStudy(item)}>{label}</button>
      </li>;
    })}</ul>
  </details>;
  const voiceFor = (text: string) => voiceId || preferredVoice(voices, /[가-힣]/.test(text) ? 'ko' : 'en')?.id || voices[0]?.id || '';
  const retryAttempt = session?.relearning?.at(-1);

  const schedules = new Map(state.dueReviews?.map(item => [item.noteId, item.reviewAt]));
  const schedule = (note: StudyNote, expanded = false) => (
    <NoteSchedule key={note.id} noteId={note.id} bridge={bridge} reviewAt={schedules.get(note.id)} expanded={expanded} />
  );
  const latest = workspace?.notes[0];
  const completedNote = session?.step === 'done' && workspace?.notes.find(note =>
    !note.selection && note.source.unitId === session.unitId && note.passageIndex === session.passageIndex);
  const noteButton = (note: StudyNote, recent = false) => (
    <button className="text-button" type="button" onClick={() => setOpenedNote(note)}>
      {t(recent ? 'ux.recent' : 'ux.openNote')}
    </button>
  );
  const excerpt = <SourceExcerpt bridge={bridge} doc={doc} start={passageStart} text={passage} className="study-source" />;
  const studySource = concept && mode === 'study' && session?.step === 'explain'
    ? <PdfConceptReader key={concept.units[0]!.id} group={concept} bridge={bridge} doc={doc} disabled={disabled}
        onSaved={note => {
          setWorkspace(prev => prev && { ...prev, notes: [note, ...prev.notes].slice(0, 100) });
          setSaved({ note, updated: false });
          pane.current?.scrollTo({ top: 0 });
        }} />
    : doc.pdf && unit
    ? mode === 'study' && <PdfPassageSource key={key} bridge={bridge} doc={doc} unit={unit} pending={disabled} count={passage.length} start={passageStart}>
        {excerpt}
      </PdfPassageSource>
    : session?.step === 'explain'
      ? <details className="study-original" open><summary>{t('study.sourceCharacters', { count: passage.length })}</summary>{excerpt}</details>
      : excerpt;
  const translationSource = <SourceExcerpt bridge={bridge} doc={doc} start={translationStart} text={translationText} className="source-text" />;
  const supportsAI = !doc.pdf || !pdfAIBlocked(state);
  const connectionHelp = supportsAI && showExplanation && (!session?.guide || session.step === 'check') && !aiAvailable && (
    <div className="study-connection">
      <p className="small-copy">{bridge.mode === 'browser' ? aiDisabledReason : t('ux.connectHelp')}</p>
      <div className="study-actions">
        {bridge.mode === 'desktop' && <button className="secondary-button" onClick={onConnect}>{t('account.studySettings')}</button>}
        <button className="text-button" onClick={() => setShowExplanation(false)}>{t('ux.continue')}</button>
      </div>
    </div>
  );
  return <><main ref={pane} className="study-pane" aria-label={t('study.region')}>
    <div className="study-topline"><div className="reading-mode"><strong aria-current="true">{t('study.together')}</strong><button className="secondary-button reading-mode-button" disabled={disabled} onClick={() => run(() => onLegacy(undefined, started && session?.step === 'explain'))}>{t('study.legacy')}</button></div><span>{t('study.tagline')}</span></div>
    <h2 className="document-heading" lang="">{doc.title}</h2>
    {doc.goal && <p className="learning-goal"><span>{t('document.goal')}</span>{doc.goal}</p>}
    {(error || drafts.error || speech.error) && <div role="alert" className="inline-error">{error && <p>{localizeText(error)}</p>}{drafts.error && <p>{errorText(new Error(drafts.error))}</p>}{speech.error && <p>{errorText(new Error(speech.error))}</p>}</div>}
    {doc.webBlocks?.some(block => block.kind === 'rich') && <p className="source-capture-help">{t('ux.captureHelp')}</p>}
    <section className="translation-source-view" hidden={mode !== 'translate'}>
      <h3>{t('ux.translationSource')}</h3>
      {doc.pdf ? mode === 'translate' && <PdfPassageSource key={`${translationUnit.id}:${translationStart}`} bridge={bridge} doc={doc} unit={translationUnit} pending={disabled} count={translationText.length} start={translationStart}>
        {translationSource}
      </PdfPassageSource> : translationSource}
      {session?.step === 'explain' && <div className="study-actions">{previousPassageButton}{nextPassageButton}</div>}
    </section>
    <div className="study-mode-content" hidden={mode !== 'study'}>
    {openedNote && openedItem && <dialog ref={noteDialog} className="document-dialog study-note-dialog" aria-labelledby="open-note-title" onCancel={event => { if (editingBusy || practice) event.preventDefault(); }} onClose={() => { setPractice(null); setOpenedNote(null); }}>
      {practice}
      <div hidden={!!practice}>
      <div className="section-heading"><h3 id="open-note-title">{openedNote.title}</h3>
        <button className="secondary-button" disabled={editingBusy} onClick={() => noteDialog.current?.close()}>{t('common.close')}</button>
      </div>
      <PracticeButton note={openedNote} item={openedItem} bridge={bridge} disabled={disabled || editingBusy} inDetail={setPractice} />
      <NoteSchedule key={openedNote.id} noteId={openedNote.id} bridge={bridge}
        reviewAt={schedules.get(openedNote.id)} onSaving={setEditingBusy} />
      <ReviewQuestionEditor key={openedNote.id} note={openedNote} item={openedItem} bridge={bridge} busy={setEditingBusy}
        onSaved={note => {
          setOpenedNote(note);
          setWorkspace(prev => prev ? { ...prev, notes: prev.notes.map(n => n.id === note.id ? note : n) } : prev);
          setSaved(prev => prev?.note.id === note.id ? { ...prev, note } : prev);
        }} />
      <NoteContents note={openedNote} open={openEvidence} disabled={disabled} doc={doc} bridge={bridge} />
      </div>
    </dialog>}
    {loading ? <p role="status">{t('study.loadingSaved')}</p> : !workspace ? (
      <button className="secondary-button" onClick={() => setRetry(value => value + 1)}>{t('common.reload')}</button>
    ) : !started ? <section className="study-start">
      {paused && <p role="status">{t('ux.paused')}</p>}
      <h3>{t(showEnd ? (session?.step === 'done' ? 'read.savedEnd' : 'read.end') :
        session?.step === 'done' ? 'read.recorded' : 'read.here')}</h3>
      {concept && session?.step === 'explain' ? <p className="small-copy">{conceptPosition} · {concept.title} · {t('pdf.page', { page: concept.firstPage })}</p> : session && <p className="small-copy">{t('read.at', { index: doc.units.findIndex(item => item.id === session.unitId) + 1, total: doc.units.length })}
        {' · '}{t('study.partPosition', { index: session.passageIndex + 1, total: passages.length })}</p>}
      <div className="study-actions">
        {showEnd && <button className="primary-button" disabled={disabled} onClick={onImport}>{t(doc.sample ? 'ux.import' : 'read.other')}</button>}
        {session?.step === 'done' && hasNextPassage &&
          <button className="primary-button" disabled={navigationDisabled} onClick={() => movePassage('next')}>{t('read.next')}</button>}
        {session?.step === 'done' || showEnd ?
          <button className="secondary-button" disabled={disabled} onClick={() => run(async () => {
            if (session?.step === 'done') await changeStep('explain');
            finishReading(false);
          })}>{t(showEnd ? 'read.last' : 'read.show')}</button>
          : <button className="primary-button" disabled={disabled} onClick={() => {
            setPaused(false); setStarted(true);
          }}>{t(session?.step === 'note' ? 'read.preview' : session?.step === 'check' ? 'read.draft' : 'read.continue')}</button>}
        {latest && noteButton(latest, true)}
      </div>
      {unfinishedList}
      {session && (session.step === 'check' || session.step === 'note') && unit && <details>
        <summary>{t('read.show')}</summary>
        {studySource}
      </details>}
    </section> : session && unit ? <>
      {saved && session.step === 'explain' && <div className="study-receipt">
        <span role="status">{t(saved.note.selection ? 'concept.saved' : saved.updated ? 'ux.updated' : 'ux.saved')}</span>
        {noteButton(saved.note)}
        {schedule(saved.note)}
      </div>}
      {session.step !== 'explain' && <ol className="study-steps" aria-label={t('study.steps')}>{(['explain', 'check', 'done'] as const).map((step, index) => <li key={step} aria-current={(session.step === 'note' ? 'check' : session.step) === step ? 'step' : undefined}><span>{index + 1}</span>{t(stepKeys[step])}</li>)}</ol>}
      {session.step === 'explain' && concept ?
        <div className="pdf-position">
          <span>{conceptPosition}</span>
          <PdfContents groups={concepts} selected={concept} disabled={disabled} jump={unitId => run(async () => {
            const value = await bridge.studySession({ type: 'pdf-section', documentId: doc.id, unitId, answer });
            if (live.current) { setSaved(null); setWorkspace(value); }
          })} />
        </div> : <p className="study-location">{[
        (!pageInfo?.segments || !section || !passage.startsWith(section)) && section,
        doc.units.length > 1 && t('read.at', { index: doc.units.indexOf(unit) + 1, total: doc.units.length }),
        page && t('pdf.page', { page }),
        !pageInfo?.segments && t('study.partPosition', { index: session.passageIndex + 1, total: passages.length }),
      ].filter(Boolean).join(' · ')}</p>}

      {session.step === 'explain' ? <section className="study-turn">
        {studySource}
        {concept && concept.units.length > 1 && <details className="concept-focus">
          <summary>{t('concept.focus')}</summary>
          <select aria-label={t('concept.focus')} value={unit.id} disabled={disabled} onChange={e => {
            const unitId = e.target.value;
            run(async () => {
              const value = await bridge.studySession({ type: 'pdf-section', documentId: doc.id, unitId, answer });
              if (live.current) { setSaved(null); setWorkspace(value); }
            });
          }}>
            {concept.units.map((item, i) => <option key={item.id} value={item.id}>{i + 1} · {item.text.replace(/\s+/g,' ').slice(0,60)}</option>)}
          </select>
        </details>}
        <div className={'study-actions reading-actions' + (doc.pdf && !concept ? ' pinned-actions' : '')}>
          {previousPassageButton}
          {nextPassageButton ?? <button className="primary-button" disabled={disabled} onClick={() => finishReading(true)}>{t('read.stop')}</button>}
          <button className="secondary-button" disabled={disabled} onClick={() => run(() => changeStep(session.resumeStep ?? 'check'))}>{t(session.resumeStep === 'note' ? 'read.preview'
            : session.resumeStep && (answer.trim() || session.unknown) ? 'read.draft' : 'study.tryQuestion')}</button>
          {(supportsAI || session.guide) && <button className="text-button explanation-toggle" disabled={disabled} aria-expanded={showExplanation} onClick={() => setShowExplanation(!showExplanation)}>{t(session.guide || aiAvailable ? 'read.guide' : 'ux.explain')}</button>}
          {!hasNextPassage && hasPreviousPassage && <span className="small-copy">{t('study.lastPassage')}</span>}
        </div>
        {unfinishedList}
        {mode === 'study' && bridge.studyPdfCopy && doc.pdf && !doc.pdf.pages.some(p => p.segments) &&
          <div className="pdf-copy"><button className="secondary-button" disabled={disabled} onClick={() => run(() => bridge.studyPdfCopy!(doc.id))}>
            {t('pdf.copy')}</button><span className="small-copy">{t('pdf.copyHelp')}</span></div>}
        {connectionHelp}
        {retryAttempt && <div className="study-relearning">
          <h3>{t('study.restartKnown')}</h3>
          <p>{t('study.retryQuestion', { question: retryAttempt.question })}</p>
          <p className="preserve-text">{t('study.retryAnswer', { answer: retryAttempt.answer || t('study.nothingYet') })}</p>
        </div>}
        {showExplanation && aiAvailable && <>
          <p className="small-copy">{t('study.sendExplanation', {
            image: page ? t('study.sendImage', { page }) : '', retry: retryAttempt ? t('study.retryPayload') : '',
            provider: explanationProvider(state.library.selectedModel)
          })}</p>
          <div className="study-actions">
            {retryAttempt && !session.guide && <button className="secondary-button" disabled={disabled} onClick={() => explain('relearn')}>{t('study.relearn')}</button>}
            <button className="secondary-button" disabled={disabled} onClick={() => explain('brief')}>{session.guide ? t('study.briefAgain') : t('study.briefRequest')}</button>
            <button className="secondary-button" disabled={disabled} onClick={() => explain('simple')}>{t('study.simple')}</button>
            <button className="secondary-button" disabled={disabled} onClick={() => explain('example')}>{t('study.example')}</button>
          </div>
        </>}
        {showExplanation && session.guide && <div className="study-explanation"><h3>{t('study.aiExplanation')}</h3><p className="small-copy">{t('model.explanation')} · {state.models.find(model => model.slug === session.guideModel)?.displayName ?? session.guideModel ?? t('common.unknown')}</p><p lang={session.guide?.identity?.responseLanguage ?? session.responseLanguage ?? 'ko'}>{session.guide.overview}</p>{session.guide.keyPoints.map((point, index) => <div key={index}><strong>{point.title}</strong><p lang={session.guide?.identity?.responseLanguage ?? session.responseLanguage ?? 'ko'}>{point.explanation}</p>{point.quote && <blockquote lang="">{point.quote}</blockquote>}</div>)}<p className="small-copy">{t('study.checkAi')}</p></div>}
      </section> : session.step === 'check' ? <section className="study-turn">
        <h3 className="study-question" lang={session.responseLanguage ?? 'ko'}>{studyQuestion(session)}</h3>
        <p>{t('study.answerHelp')}</p>
        <details>
          <summary>{t('study.sourceIfStuck')}</summary>
          {studySource}
        </details>
        <label className="field-label">{t('study.answer')}
          <textarea ref={inputRef} lang="" className="study-answer" onKeyDown={event => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                event.preventDefault();
                if (!event.repeat && !navigationDisabled && answer.trim()) completePassage();
              }
            }} value={answer} maxLength={10000} disabled={answerDisabled}
            onChange={event => editAnswer(event.target.value)} placeholder={t('study.answerPlaceholder')} />
        </label>
        <p className="small-copy">{t('count.characters', { count: answer.length })}
          {answer && <> · {answer === session.answer ? t('study.savedAnswer') : t(drafts.error ? 'ux.noDraft' : 'study.draftAnswer')}</>}
        </p>
        {currentFeedback && <AnswerFeedbackContents value={currentFeedback} />}
        {session.answerFeedback && !currentFeedback && <p className="small-copy">{t('study.feedbackStale')}</p>}
        {aiAvailable && answer.trim() && <p className="small-copy">{t('study.feedbackSend', { provider: explanationProvider(state.library.selectedModel) })}</p>}
        <div className="study-actions answer-actions">
          <button className="primary-button" aria-keyshortcuts="Meta+Enter Control+Enter" disabled={navigationDisabled || !answer.trim()} onClick={completePassage}>{t(hasNextPassage ? 'ux.saveNext' : 'ux.saveFinish')}</button>
          <button className="text-button" disabled={disabled || !!drafts.error} onClick={() => run(() => changeStep('explain'))}>{t('read.toRead')}</button>
          {laterButton}
          {supportsAI && <button className="secondary-button" disabled={disabled || !answer.trim()}
            aria-expanded={aiAvailable ? undefined : showExplanation}
            onClick={() => aiAvailable ? run(feedback) : setShowExplanation(!showExplanation)}>{t('study.answerFeedback')}</button>}
        </div>
        {connectionHelp}
        <div className="study-options">
          <details className="study-stuck">
            <summary>{t('study.unknown')}</summary>
            <div className="study-actions">
              <button className="secondary-button" disabled={disabled} onClick={() => run(relearn)}>{t('ux.reread')}</button>
              <button className="text-button" disabled={disabled} onClick={() => run(() => saveAnswer(true, true))}>{t('study.saveUnknown')}</button>
            </div>
          </details>
          <details className="study-more">
            <summary>{t('ux.more')}</summary>
            <div className="study-actions">
              <button className="secondary-button" disabled={disabled || !answer.trim()} onClick={() => run(async () => {
                await saveAnswer(false, false);
                if (live.current) { setPaused(true); setStarted(false); }
              })}>{t('study.saveAnswer')}</button>
              <button className="secondary-button" disabled={disabled || !answer.trim()} onClick={() => run(() => saveAnswer(false, true))}>{t('study.saveAndNote')}</button>

            </div>
          </details>
        </div>
      </section> : session.step === 'note' ? <section className="study-turn">
        <h3>{t('study.notePrompt')}</h3>
        <p className="study-origin">{session.answerFeedback ? t('study.saveFeedbackHelp') : session.guide ? t('study.saveAiHelp') : t('study.saveSourceHelp')}</p>
        {session.guide ? <p className="preserve-text" lang={session.guide.identity?.responseLanguage ?? session.responseLanguage ?? 'ko'}>{session.guide.overview}</p>
          : <NoteExcerpt text={passage} page={page} />}
        <h4>{t('study.answer')}</h4>
        {session.unknown && <p>{t('study.unknownNote')}</p>}
        {session.answer && <p className="preserve-text" lang="">{session.answer}</p>}
        {session.answerFeedback && <AnswerFeedbackContents value={session.answerFeedback} />}
        <p className="small-copy">{t('study.notePreviewSource', { title: doc.title, index: session.passageIndex + 1, count: session.terms.length })}
          {page ? ' · ' + t('pdf.page', { page }) : ''}
        </p>
        <div className="study-actions">
          <button className="primary-button" disabled={disabled} onClick={() => run(async () => {
            showSaved(await bridge.saveStudyNote(doc.id));
          })}>{t('study.saveNote')}</button>
          <button className="text-button" disabled={disabled} onClick={() => run(() => changeStep('check'))}>{t('study.editAnswer')}</button>
          {laterButton}
        </div>
      </section> : <section className="study-turn study-complete">
        <div role="status"><h3>{t(saved?.updated ? 'ux.updated' : 'study.completed')}</h3></div>
        {completedNote && <>
          <p className="preserve-text">{completedNote.unknown ? t('ux.revisit') : completedNote.userAnswer}</p>
          {noteButton(completedNote)}
          {schedule(completedNote)}
        </>}<div className="study-actions"><button className="secondary-button" disabled={disabled} onClick={() => setStarted(false)}>{t('study.finish')}</button>{hasNextPassage && <button className="primary-button" disabled={disabled} onClick={() => movePassage('next')}>{t('study.next')}</button>}</div>    {!hasNextPassage && <p className="small-copy">{t('study.terminal')}</p>}
        {!hasNextPassage && <button className="secondary-button" disabled={disabled} onClick={onImport}>{t(doc.sample ? 'ux.import' : 'read.other')}</button>}</section>}

    </> : <p role="alert">{t('study.locationMissing')}</p>}
    {working && <p role="status" className="small-copy">{t('common.processing')}{state.busy?.kind === 'feedback' ? t('study.waitingFeedback') : state.busy?.kind === 'guide' ? t('study.waitingAi') : ''}</p>}{state.busy && state.busy.kind !== 'translation' && <button className="text-button" onClick={() => { void bridge.cancelRequest().catch(cause => setError(errorText(cause))); }}>{t('study.cancelAi')}</button>}

    </div>
  </main><AuxiliaryPanel>
    <div hidden={mode !== 'translate'}><SourceTranslationPanel bridge={bridge} state={state} doc={doc} unitId={translationUnit.id} passageIndex={session && unit ? session.passageIndex : undefined} translation={translation} disabled={pending || working || loading} /></div>
    <div hidden={mode !== 'study'}><details className="study-listening"><summary>{t('speech.tools')}</summary>{session?.step === 'explain' && <section className="study-speech" aria-label={t('speech.region')}><div className="study-actions"><button className="secondary-button" disabled={disabled || voices.length === 0 || speech.status !== 'idle'} onClick={() => run(() => bridge.speakStudy(doc.id, 'source', voiceFor(passage), rate))}>{t('speech.source')}</button><button className="secondary-button" disabled={disabled || voices.length === 0 || !session.guide || speech.status !== 'idle'} onClick={() => run(() => bridge.speakStudy(doc.id, 'explanation', voiceFor(session.guide?.overview ?? ''), rate))}>{t('speech.explanation')}</button>{speech.status === 'speaking' && <button className="text-button" disabled={speechControlDisabled} onClick={() => { void controlSpeech('pause'); }}>{t('speech.pause')}</button>}{speech.status === 'paused' && <button className="text-button" disabled={speechControlDisabled} onClick={() => { void controlSpeech('resume'); }}>{t('speech.resumeListening')}</button>}{speech.status !== 'idle' && <button className="text-button" disabled={speechControlDisabled} onClick={() => { void controlSpeech('stop'); }}>{t('speech.stopListening')}</button>}</div><p className="small-copy">{speech.status === 'speaking' ? t('speech.speaking') : speech.status === 'paused' ? t('speech.paused') : voices.length === 0 ? t('speech.noLocalVoice') : t('speech.deviceHelp', { voice: voices.find(voice => voice.id === voiceFor(session.guide?.overview ?? passage))?.name ?? t('speech.checkVoice') })}</p><details><summary>{t('speech.settings')}</summary><div className="voice-settings"><label>{t('speech.voiceLabel')}<select value={voiceId} disabled={disabled || speech.status !== 'idle'} onChange={event => setVoiceId(event.target.value)}><option value="">{t('speech.autoVoice')}</option>{voices.map(voice => <option key={voice.id} value={voice.id}>{voice.name} · {voice.lang}</option>)}</select></label><label>{t('speech.rate')}<select value={rate} disabled={disabled || speech.status !== 'idle'} onChange={event => setRate(Number(event.target.value))}>{[0.75, 1, 1.25, 1.5].map(value => <option key={value} value={value}>{formatNumber(value)}{t('speech.speedSuffix')}</option>)}</select></label></div></details></section>}</details><details className="study-activity">
      <summary>{t('read.history')}</summary>
      <ul>
        <li>{t('read.marked', { count: doc.readUnitIds.length })}</li>
        <li>{t('ux.noteCount', { count: noteCount })}</li>
        <li>{t('read.questions', { count: doc.questionNotes?.length ?? 0 })}</li>
        <li>{t('read.returnCount', { count: state.documents?.find(item => item.id === doc.id)?.revisitCount ?? 0 })}</li>
        <li>{t('read.planned', { count: state.dueReviews?.filter(item => item.documentId === doc.id).length ?? 0 })}</li>
      </ul>
    </details>
    <SavedNotes notes={workspace?.notes} count={noteCount} doc={doc} bridge={bridge} disabled={disabled}
      state={state} open={openEvidence} noteButton={noteButton} />
    {session && started && <TermLookup key={`${key}:${scope.kind}:${scope.kind === 'folder' ? scope.folderId : ''}`} scope={scope} scopeName={scopeName} provider={explanationProvider(state.library.selectedModel)} bridge={bridge} documentId={doc.id} disabled={disabled} aiAvailable={aiAvailable} request={request} add={addTerm} />}</div>
  </AuxiliaryPanel></>;
}
