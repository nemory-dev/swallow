import type { AppLanguage } from '../shared/i18n.js';
import { useLanguage } from './LanguageContext.js';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ReadingUnit, StudyDocument, SwallowBridge, VisualEvidence } from '../shared/types.js';
import { unitPage } from '../learning/pdf.js';
import type { PdfBox } from '../learning/pdf-position.js';
import { useUpdatePreparation } from './update-preparation.js';

export function VisualEvidenceList({ evidence, onPage, responseLanguage = 'ko' }: { evidence?: VisualEvidence[]; onPage: (page: number) => void; responseLanguage?: AppLanguage }) {
  const { t } = useLanguage();
  if (!evidence?.length) return null;
  return <div className="visual-evidence"><h4>{t('pdf.visualEvidence')}</h4>{evidence.map((item, index) => <div key={index}>
    <button className="text-button" onClick={() => onPage(item.page)}>{t('pdf.openEvidence', { page: item.page })} ↗</button>
    <p lang={responseLanguage}>{item.description}</p><p className="small-copy">{t('pdf.uncertaintyLabel')} {item.uncertainty}</p>
  </div>)}</div>;
}

export function PdfPassageSource({ bridge, doc, unit, pending, children, count, start }: {
  bridge: SwallowBridge; doc: StudyDocument; unit: ReadingUnit; pending: boolean;
  children: ReactNode; count: number;
  /** Where the passage begins in the source. Given only when one passage is read at a time. */
  start?: number;
}) {
  const { t } = useLanguage();
  const [showText, setShowText] = useState(false);
  const revealText = useCallback(() => setShowText(true), []);
  const page = unitPage(doc, unit)?.page;
  if (!page) return children;
  if (doc.pdf?.pages[page - 1]?.segments) return <>
    {children}
    <PdfOriginal bridge={bridge} doc={doc} unit={unit} pending={pending} requestedPage={null} />
  </>;
  return <>
    <details className="study-pdf" open>
      <summary>{t('study.pdfSource', { page })}</summary>
      {start === undefined && <p className="small-copy">{t('pdf.passageFiguresHelp')}</p>}
      <PdfReader bridge={bridge} doc={doc} unit={unit} requestedPage={null} pending={pending} onPageError={revealText}
        passageStart={start} passageEnd={start === undefined ? undefined : start + count} />
    </details>
    <details className="study-original" open={showText} onToggle={event => setShowText(event.currentTarget.open)}>
      <summary>{t('pdf.extractedPassage', { page, count })}</summary>
      {children}
    </details>
  </>;
}

export function PdfOriginal({ collapsed, ...props }: React.ComponentProps<typeof PdfReader> & { collapsed?: boolean }) {
  const { t } = useLanguage();
  const page = unitPage(props.doc, props.unit);
  const [shown, setShown] = useState(!!props.requestedPage);
  useEffect(() => { if (props.requestedPage) setShown(true); }, [props.requestedPage]);
  if (!page || (!collapsed && !page.segments)) return <PdfReader {...props} />;
  return <details className="study-pdf" open={shown} onToggle={event => setShown(event.currentTarget.open)}>
    <summary>{t('pdf.original', { page: page.page })}</summary>
    {shown && <PdfReader {...props} />}
  </details>;
}

export function PdfReader({ bridge, doc, unit, requestedPage, pending, onPageError, passageStart, passageEnd }: {
  bridge: SwallowBridge; doc: StudyDocument; unit: ReadingUnit; requestedPage: { page: number } | null; pending: boolean;
  onPageError?: () => void; passageStart?: number; passageEnd?: number;
}) {
  const { t, formatNumber, errorText, localizeText } = useLanguage();
  const currentPage = unitPage(doc, unit)!.page;
  const [page, setPage] = useState(currentPage);
  const [image, setImage] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [boxes, setBoxes] = useState<PdfBox[]>();
  const framed = passageStart !== undefined && passageEnd !== undefined;
  const marks = framed && page === currentPage ? boxes : undefined;
  const metadata = doc.pdf!.pages[page - 1]!;
  const noteKey = `swallow.pdf-note.${doc.id}.${page}`;
  useEffect(() => { if (error && page === currentPage) onPageError?.(); }, [error, page, currentPage, onPageError]);
  useUpdatePreparation(async () => {
    if (savingRef.current) throw new Error('PDF 메모 저장을 마친 뒤 업데이트해 주세요.');
    if (noteError) throw new Error('PDF 임시 메모 저장소에 문제가 있습니다. 그림 메모를 저장한 뒤 업데이트해 주세요.');
    if (note !== (metadata.note ?? '')) await saveNote();
  });
  useEffect(() => { if (requestedPage !== null) setPage(requestedPage.page); }, [requestedPage]);
  useEffect(() => {
    try { setNote(localStorage.getItem(noteKey) ?? metadata.note ?? ''); }
    catch { setNote(metadata.note ?? ''); setNoteError('임시 메모를 읽지 못했습니다. 이동 전 메모 저장을 눌러 주세요.'); }
  }, [noteKey, metadata.note]);
  useEffect(() => {
    let live = true;
    setImage(null); setError(null); setLoading(true);
    void bridge.renderPdfPage(doc.id, page).then(value => { if (live) setImage(value); })
      .catch(cause => { if (live) setError(errorText(cause, 'errors.pdfPage')); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [bridge, doc.id, page, retry]);
  useEffect(() => {
    let live = true;
    setBoxes(undefined);
    if (passageStart === undefined || passageEnd === undefined) return;
    // A missing position never blocks reading: the page is still shown from the top.
    void (bridge.pdfPassage?.(doc.id, passageStart, passageEnd) ?? Promise.resolve([])).catch(() => [])
      .then(value => { if (live) setBoxes(value); });
    return () => { live = false; };
  }, [bridge, doc.id, passageStart, passageEnd]);
  const showPassage = useCallback(() => {
    const pane = frame.current, img = pane?.querySelector('img');
    if (!pane || !img?.complete) return;
    pane.scrollTop = marks?.length ? Math.min(...marks.map(box => box[1])) * img.clientHeight - 24 : 0;
  }, [marks]);
  // Resizing the window or a side panel rescales the page, so the old scroll offset no longer fits.
  useEffect(() => {
    showPassage();
    if (!frame.current) return;
    const observer = new ResizeObserver(showPassage);
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [showPassage, image]);
  function editNote(value: string) {
    setNote(value); setNoteError(null);
    try { localStorage.setItem(noteKey, value); }
    catch { setNoteError('임시 메모 자동 보관에 실패했습니다. 이동 전 메모 저장을 눌러 주세요.'); }
  }
  async function saveNote() {
    if (savingRef.current) throw new Error('PDF 메모를 저장하는 중입니다.');
    savingRef.current = true;
    setSaving(true); setNoteError(null);
    try {
      await bridge.study({ type: 'save-pdf-note', documentId: doc.id, page, note });
      try { localStorage.removeItem(noteKey); } catch { /* Saved note remains in library.json. */ }
    } catch (cause) { setNoteError(errorText(cause, 'errors.noteSave')); throw cause; }
    finally { savingRef.current = false; setSaving(false); }
  }
  const preview = image && <button className="pdf-page-preview" aria-label={t('pdf.zoomPage', { page })} onClick={() => { setZoom(100); dialog.current?.showModal(); }}>
    <img src={image} alt={t('pdf.pageAlt', { page })} onLoad={showPassage} />
    {marks?.map(([x, y, w, h], i) => <span key={i} className="pdf-mark" aria-hidden="true" style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }} />)}
  </button>;
  return <section className="pdf-reader" id="pdf-reader" aria-label={t('pdf.region')}>
    <div className="pdf-toolbar"><strong>{t('pdf.position', { page, total: doc.pdf!.pages.length })}</strong>
      <div className="pdf-navigation">
      <button className="secondary-button" aria-label={t('pdf.previous')} title={t('pdf.previous')} disabled={page <= 1 || loading || saving} onClick={() => setPage(page - 1)}>‹</button>
      <input aria-label={t('pdf.pageNumber')} type="number" min={1} max={doc.pdf!.pages.length} value={page} disabled={loading || saving} onChange={event => { const value = Number(event.target.value); if (Number.isInteger(value) && value >= 1 && value <= doc.pdf!.pages.length) setPage(value); }} />
      <button className="secondary-button" aria-label={t('pdf.next')} title={t('pdf.next')} disabled={page >= doc.pdf!.pages.length || loading || saving} onClick={() => setPage(page + 1)}>›</button>
      {page !== currentPage && <button className="text-button" disabled={loading || saving} onClick={() => setPage(currentPage)}>{t('pdf.backToPassage', { page: currentPage })}</button>}
      </div>
      <button className="text-button" disabled={!image} onClick={() => { setZoom(100); dialog.current?.showModal(); }}>{t('pdf.zoom')} ↗</button>
    </div>
    {loading && !framed && <p role="status" className="small-copy">{t('pdf.loading')}</p>}
    {error && <p className="inline-error" role="alert">{localizeText(error)} <button className="text-button" onClick={() => setRetry(value => value + 1)}>{t('pdf.retry')}</button></p>}
    {framed ? !error && <div className="pdf-frame" ref={frame}>{loading && <p role="status" className="small-copy">{t('pdf.loading')}</p>}{preview}</div> : preview}
    {framed && marks && image && <p className="small-copy">{t(marks.length ? 'pdf.marked' : 'pdf.unmarked')}</p>}
    <p className="small-copy">{metadata.method === 'ocr' ? t('pdf.ocrHelp') : metadata.method === 'empty' ? t('pdf.emptyHelp') : t('pdf.textHelp')} {t('pdf.passagePage', { page: currentPage })}</p>
    <details className="pdf-note"><summary>{t('pdf.figureNote')}</summary><p className="small-copy">{t('pdf.figureNoteHelp')}</p>
      {noteError && <p className="inline-error" role="alert">{errorText(new Error(noteError))}</p>}<textarea lang="" aria-label={t('pdf.noteLabel', { page })} value={note} maxLength={3000} disabled={saving || pending} onChange={event => editNote(event.target.value)} />
      <button className="secondary-button" disabled={saving || pending || note.trim() === (metadata.note ?? '')} onClick={() => void saveNote().catch(() => {})}>{saving ? t('common.saving') : t('pdf.saveNote')}</button>
    </details>
    <dialog ref={dialog} className="pdf-dialog"><div className="pdf-toolbar"><strong>{t('pdf.zoomTitle', { page })}</strong><label>{t('pdf.zoomAction')} <input aria-label={t('pdf.zoomLabel')} type="range" min={50} max={250} step={25} value={zoom} onChange={event => setZoom(Number(event.target.value))} /> {formatNumber(zoom)}%</label><button className="secondary-button" onClick={() => dialog.current?.close()}>{t('common.close')}</button></div><div className="pdf-zoom-scroll">{image && <img style={{ width: `${zoom}%` }} src={image} alt={t('pdf.zoomedAlt', { page })} />}</div></dialog>
  </section>;
}
