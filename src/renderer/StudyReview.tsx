import { CardFigure } from './PdfFigure.js';
import { NoteExcerpt } from './PdfStudyText.js';
import { reviewDisplay, reviewPrompt } from '../learning/review.js';
import { useWorkspace } from './WorkspaceLayout.js';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DocumentSummary, DueReview, Rating, StudyNote, SwallowBridge } from '../shared/types.js';
import { useLanguage } from './LanguageContext.js';

export function NoteSchedule({ bridge, noteId, reviewAt, expanded = false, reviewing = false, onSaved, onSaving }: {
  bridge: SwallowBridge; noteId: string; reviewAt?: string; expanded?: boolean; reviewing?: boolean;
  onSaved?: (rating: Rating | null) => void; onSaving?: (saving: boolean) => void;
}) {
  const { t, formatDate } = useLanguage();
  const [editing, setEditing] = useState(reviewing || (expanded && !reviewAt));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [removed, setRemoved] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    if (reviewAt && !reviewing) setEditing(false);
    setFailed(false);
  }, [reviewAt, reviewing]);

  async function save(rating: Rating | null) {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    onSaving?.(true);
    setFailed(false);
    try {
      await bridge.scheduleNoteReview(noteId, rating);
      onSaved?.(rating);
      setRemoved(rating === null);
      setEditing(false);
    } catch {
      setFailed(true);
    } finally {
      lock.current = false;
      setSaving(false);
      onSaving?.(false);
    }
  }

  if (!editing) return <div className="note-schedule">
    <span role="status">{reviewAt
      ? t('review.next', { date: formatDate(reviewAt, { dateStyle: 'medium', timeStyle: 'short' }) })
      : removed && t(reviewing ? 'ux.reviewDone' : 'ux.scheduleRemoved')}</span>
    <button className="text-button" onClick={() => setEditing(true)}>{t(reviewAt ? 'ux.change' : 'ux.schedule')}</button>
  </div>;

  return <div className="note-schedule editing">
    <strong>{t('ux.when')}</strong>
    <div className="study-actions">
      <button className="secondary-button" disabled={saving} onClick={() => save('again')}>{t('ux.tomorrow')}</button>
      <button className="secondary-button" disabled={saving} onClick={() => save('hard')}>{t('review.afterDays', { count: 3 })}</button>
      <button className="secondary-button" disabled={saving} onClick={() => save('good')}>{t('review.afterDays', { count: 7 })}</button>
      {reviewAt && <button className="text-button" disabled={saving} onClick={() => save(null)}>
        {t(reviewing ? 'ux.finishReview' : 'ux.remove')}
      </button>}
      {!reviewing && <button className="text-button" disabled={saving} onClick={() => { setEditing(false); setFailed(false); }}>
        {t(reviewAt ? 'common.close' : 'ux.later')}
      </button>}
    </div>
    {failed && <p role="alert" className="inline-error">{t('ux.scheduleError')}</p>}
  </div>;
}

export function ReviewQuestionEditor({ note, item, bridge, onSaved, busy }: {
  note: StudyNote; item: ReviewLocation; bridge: SwallowBridge; onSaved: (note: StudyNote) => void; busy: (saving: boolean) => void;
}) {
  const { t } = useLanguage();
  const current = reviewDisplay(item, note.title, t).question;
  const [edited, setEdited] = useState<string>();
  const draft = edited ?? current;
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'reset' | 'error'>('idle');
  const saving = status === 'saving';
  const lock = useRef(false);
  async function save(question: string | null) {
    if (lock.current) return;
    lock.current = true;
    busy(true); setStatus('saving');
    try {
      const result = await bridge.setReviewQuestion(note.id, question);
      setEdited(undefined);
      setStatus(question ? 'saved' : 'reset');
      onSaved(result);
    } catch { setStatus('error'); }
    finally { lock.current = false; busy(false); }
  }
  return <details className="review-editor">
    <summary>{t('review.edit')}</summary>
    <p className="small-copy">{t('review.promptHelp')}</p>
    <label className="field-label">{t('review.prompt')}
      <textarea value={draft} lang="" disabled={saving} maxLength={1500} onChange={event => {
        setStatus('idle'); setEdited(event.target.value);
      }} />
    </label>
    <div className="study-actions">
      <button className="primary-button" disabled={saving || !draft.trim() || draft.trim() === current}
        onClick={() => save(draft.trim())}>{t('review.save')}</button>
      <button className="text-button" disabled={saving || (!note.reviewQuestion && draft === current)}
        onClick={() => save(null)}>{t('review.reset')}</button>
    </div>
    {status === 'error' && <p role="alert" className="inline-error">{t('review.failed')}</p>}
    {(status === 'saved' || status === 'reset') && <p role="status">{t(status === 'saved' ? 'review.saved' : 'review.resetDone')}</p>}
  </details>;
}

function ReviewFigure({ bridge, note }: { bridge: SwallowBridge; note: StudyNote }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [figure, setFigure] = useState<{ image: string; memo: string }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [zoom, setZoom] = useState(100);
  useEffect(() => {
    if (!open || figure) return;
    let live = true;
    setFailed(false);
    void bridge.reviewFigure(note.id).then(result => {
      if (live) setFigure(result);
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [note.id, bridge, open, attempt, figure]);

  if (!note.page) return null;
  return <details className="review-figure" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{t('review.figure', { page: note.page })}</summary>
    {failed ? <p role="alert">{t('review.noFigure')} <button className="secondary-button"
      onClick={() => { setFigure(undefined); setAttempt(n => n + 1); }}>{t('pdf.retry')}</button></p>
      : !figure ? <p role="status">{t('common.processing')}</p> : <>
        <label>{t('pdf.zoomAction')} <input type="range" min={100} max={300} step={25} value={zoom}
          onChange={event => setZoom(Number(event.target.value))} /> {zoom}%</label>
        <div className="review-image" tabIndex={0}><img alt={t('pdf.pageAlt', { page: note.page })}
          src={figure.image} style={{ width: zoom + '%' }} onError={() => setFailed(true)} /></div>
        {figure.memo && <p className="preserve-text" lang="">{figure.memo}</p>}
      </>}
  </details>;
}

type ReviewLocation = Omit<DueReview, 'reviewAt'> & { sourceHash?: string };
export function ReviewSummary({ item, title, date, revisit }: {
  item: ReviewLocation; title: string; date: string; revisit?: boolean;
}) {
  const { t, formatDate } = useLanguage();
  const { question, lang, detail } = reviewDisplay(item, title, t);
  return <>
    <strong className="review-question" lang={lang} title={question}>{question}</strong>
    <span className="review-meta">{[revisit && t('ux.revisit'), detail, formatDate(date)].filter(Boolean).join(' · ')}</span>
  </>;
}

type ReviewActions = {
  reviewAt: string; skip: () => void; complete: (rating: Rating | null) => void;
  setSaving: (saving: boolean) => void;
};

export function PracticeButton({ note, item, bridge, disabled, inDetail }: {
  note: StudyNote; item: ReviewLocation; bridge: SwallowBridge; disabled: boolean;
  inDetail?: (view: ReactNode) => void;
}) {
  const { t } = useLanguage();
  const { setPractice } = useWorkspace();
  return <button className="text-button practice-button" disabled={disabled} onClick={event => {
    const trigger = event.currentTarget;
    const panel = trigger.closest<HTMLElement>(inDetail ? 'dialog' : '.auxiliary-pane');
    const scroll = panel?.scrollTop ?? 0;
    const present = inDetail ?? setPractice;
    present(<Practice key={note.id} item={{ ...item, sourceHash: note.source.sourceHash }} bridge={bridge} detail={!!inDetail} close={() => {
      present(null);
      requestAnimationFrame(() => {
        if (panel) panel.scrollTop = scroll;
        if (trigger.getClientRects().length) trigger.focus({ preventScroll: true });
        else document.querySelector<HTMLButtonElement>('[aria-controls="auxiliary-panel"]')?.focus();
      });
    }} />);
  }}>{t('review.now')}</button>;
}

function Practice({ item, bridge, detail, close }: {
  item: ReviewLocation; bridge: SwallowBridge; detail: boolean; close: () => void;
}) {
  const { t, errorText } = useLanguage();
  const title = useRef<HTMLHeadingElement>(null);
  const [speechError, setSpeechError] = useState<unknown>();
  useEffect(() => {
    let live = true;
    void bridge.controlSpeech('stop').catch(error => { if (live) setSpeechError(error); });
    return () => { live = false; };
  }, [bridge]);
  useEffect(() => {
    title.current?.closest('dialog')?.scrollTo({ top: 0 });
    title.current?.focus({ preventScroll: true });
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || (!detail && document.querySelector('dialog[open]'))) return;
      event.preventDefault();
      close();
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [close, detail]);
  return <section className="study-review practice">
    <div className="section-heading">
      <h2 ref={title} tabIndex={-1}>{t('review.now')}</h2>
      <button className="secondary-button" onClick={close}>{t(detail ? 'review.toNote' : 'review.list')}</button>
    </div>
    <p className="small-copy">{t('review.unchanged')}</p>
    {!!speechError && <p role="alert">{errorText(speechError)}</p>}
    <ReviewCard item={item} bridge={bridge} />
  </section>;
}

// Only the scheduled queue supplies actions. One-off practice has no scheduling path.
function ReviewCard({ item, bridge, actions }: {
  item: ReviewLocation; bridge: SwallowBridge; actions?: ReviewActions;
}) {
  const { t } = useLanguage();
  const [note, setNote] = useState<StudyNote>();
  const [revealed, setRevealed] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setFailed(false);
    void bridge.getStudyNote(item.noteId!).then(result => {
      if (result.id !== item.noteId || (item.sourceHash && item.sourceHash !== result.source.sourceHash) ||
          result.source.documentId !== item.documentId || result.source.unitId !== item.unitId ||
          result.passageIndex !== item.passageIndex) throw new Error('Study note mismatch');
      if (current) setNote(result);
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [bridge, item, retry]);
  if (failed) return <>
    <p role="alert">{t('ux.reviewLoad')}</p>
    <button className="secondary-button" onClick={() => setRetry(value => value + 1)}>{t('common.reload')}</button>
    {actions && <button className="text-button" onClick={actions.skip}>{t('ux.reviewLater')}</button>}
  </>;
  if (!note) return <p role="status">{t('study.loadingSaved')}</p>;
  const { question, lang, detail } = reviewDisplay({ ...item, prompt: reviewPrompt(note) }, note.title, t);
  const hint = note.sourceExcerpt.replace(/^# PDF \d+쪽\s*/, '').trim().split('\n')[0]?.slice(0, 72);
  return <>
    {detail && <p className="small-copy">{detail}</p>}
    <h3 aria-live={actions ? undefined : 'polite'} lang={lang}>{question}</h3>
    {revealed ? <>
      {note.reviewQuestion && <p className="small-copy">{t('review.original')} · {note.question}</p>}
      <h4>{t('ux.previousAnswer')}</h4>
      {note.unknown && <p>{t('ux.revisit')}</p>}
      <p className="preserve-text" lang="">{note.userAnswer || t('study.noAnswerUnknown')}</p>
      <h4>{t('study.sourceExcerpt')}</h4>
      <CardFigure bridge={bridge} note={note} />{note.selection?.context && <p className="preserve-text">{note.selection.context}</p>}
      <NoteExcerpt text={note.sourceExcerpt} page={note.page} />
      {note.page && <ReviewFigure bridge={bridge} note={note} />}
      {actions && <NoteSchedule bridge={bridge} noteId={note.id} reviewAt={actions.reviewAt}
        reviewing onSaved={actions.complete} onSaving={actions.setSaving} />}
    </> : <>
      <p>{t('ux.think')}</p>
      {hint && <details onToggle={event => setHintOpen(event.currentTarget.open)}>
        <summary>{t('review.hint')}</summary>
        {hintOpen && <p lang="">{hint}</p>}
      </details>}
      <div className="study-actions">
        <button className="primary-button" onClick={() => setRevealed(true)}>{t('ux.reveal')}</button>
        {actions && <button className="text-button" onClick={actions.skip}>{t('ux.reviewLater')}</button>}
      </div>
    </>}
  </>;
}

const reviewKey = (item: DueReview) => JSON.stringify([item.documentId, item.unitId, item.noteId, item.reviewAt]);

export function ReviewDialog({ bridge, items, documents, liveReviews, onClose, openReading }: {
  bridge: SwallowBridge; items: DueReview[]; documents: DocumentSummary[]; liveReviews: DueReview[];
  onClose: () => void; openReading: (item: DueReview) => void;
}) {
  const { t, formatDate } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [selected, setSelected] = useState(items.length === 1 ? items[0] : undefined);
  const [handled, setHandled] = useState<DueReview[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [result, setResult] = useState<Rating | null | undefined>();
  const [saving, setSaving] = useState(false);
  const active = new Map(liveReviews.map(item => [reviewKey(item), item]));
  const titles = new Map(documents.map(doc => [doc.id, doc.title]));
  const remaining = items.filter(item => active.has(reviewKey(item)) && !handled.includes(item));
  const next = remaining[0];
  const close = () => dialog.current?.close();
  const choose = (item?: DueReview) => {
    if (item && !item.noteId) { openReading(item); return; }
    setResult(undefined); setSelected(item);
  };
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    dialog.current?.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [selected, result]);
  const skip = () => {
    const other = remaining.find(item => item !== selected);
    if (!other || !selected) { close(); return; }
    setSkipped(value => value + 1);
    setHandled(previous => [...previous, selected]);
    choose(other.noteId ? other : undefined);
  };
  const newDate = selected && liveReviews.find(item => item.noteId === selected.noteId)?.reviewAt;
  return <dialog ref={dialog} className="document-dialog study-review" aria-labelledby="review-title"
    onCancel={event => { if (saving) event.preventDefault(); }} onClose={onClose}>
    <div className="section-heading">
      <h2 id="review-title" ref={heading} tabIndex={-1}>{t(selected ? 'ux.review' : 'library.dueToday')}</h2>
      <button className="secondary-button" disabled={saving} onClick={close}>{t('common.close')}</button>
    </div>
    {!selected ? <ul>{remaining.map(item => (
      <li key={reviewKey(item)}>
        <button onClick={() => choose(item)}>
          <ReviewSummary item={active.get(reviewKey(item))!} title={titles.get(item.documentId) ?? ''} date={item.reviewAt} />
        </button>
      </li>
    ))}</ul> : result !== undefined ? <>
      <p role="status">{result && newDate ? t('review.next', { date: formatDate(newDate, { dateStyle: 'medium', timeStyle: 'short' }) }) : t('ux.reviewDone')}</p>
      {!next && <p>{t(skipped ? 'review.skipped' : 'review.clear')}</p>}
      <div className="study-actions">
        {next && <button className="primary-button" onClick={() => choose(next)}>{t(next.noteId ? 'review.more' : 'review.nextFree')}</button>}
        <button className="secondary-button" onClick={close}>{t('review.back')}</button>
      </div>
    </> : !saving && !active.has(reviewKey(selected)) ? <p role="alert">{t('review.unavailable')}</p> : <>
      <p className="small-copy">{t('review.progress', { index: handled.length + 1, total: items.length })}</p>
      <ReviewCard key={reviewKey(selected)} item={selected} bridge={bridge} actions={{
        reviewAt: selected.reviewAt, skip, setSaving,
        complete: rating => { setHandled(previous => [...previous, selected]); setResult(rating); },
      }} />
    </>}
    {selected && remaining.length > 0 && items.length > 1 &&
      <button className="text-button" disabled={saving} onClick={() => choose()}>{t('review.list')}</button>}
    {!selected && !next && <p>{t('review.unavailable')}</p>}
  </dialog>;
}
