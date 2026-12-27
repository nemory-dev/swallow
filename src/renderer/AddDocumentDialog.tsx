import { useLanguage } from './LanguageContext.js';
import { useEffect, useRef, useState } from 'react';
import type { AddDocumentInput, ImportedDocument, LearningFolder, PdfImportState, SwallowBridge } from '../shared/types.js';
import { pastedLink } from '../learning/reading.js';
import { SourceExcerpt } from './SourceExcerpt.js';

function ImportProgress({ state, onCancel }: { state: PdfImportState; onCancel: () => void }) {
  const { t, localizeText } = useLanguage();
  const [pages, setPages] = useState<string[]>([]);
  const [preview, setPreview] = useState(0);
  useEffect(() => {
    if (!state.completed) { setPages([]); setPreview(0); }
    else if (state.preview) {
      const end = state.completed, batch = state.preview;
      setPages(prior => [...prior.slice(0, end - batch.length), ...batch]);
    }
  }, [state]);
  return <>
    {state.status !== 'idle' && <p className="small-copy" role="status">{localizeText(state.message)}{state.status === 'importing' && <button type="button" className="text-button" onClick={onCancel}>{t('document.cancelImport')}</button>}</p>}
    {!!state.total && <><progress value={state.completed ?? 0} max={state.total} />
      <p className="small-copy">{t('concept.progress', { count: state.completed ?? 0, total: state.total })}</p>
      {!!pages.length && <details><summary>{t('concept.preview')}</summary>
        <select value={preview} onChange={e => setPreview(Number(e.target.value))} aria-label={t('concept.page')}>
          {pages.map((_, i) => <option key={i} value={i}>{t('pdf.page', { page: i + 1 })}</option>)}
        </select><p className="preserve-text" style={{ maxHeight: '35vh', overflow: 'auto' }}>{pages[preview] || t('pdf.emptyHelp')}</p>
      </details>}</>}
  </>;
}

export function AddDocumentDialog({ bridge, folders, initialFolderId, importState, pending, error, onClose, onAdd, onImport, onCancelImport }: {
  bridge: SwallowBridge; folders: LearningFolder[]; initialFolderId: string | null; importState: PdfImportState;
  pending: boolean; error: string | null; onClose: () => void;
  onAdd: (input: AddDocumentInput) => Promise<void>; onImport: (folderId: string | null) => Promise<void>; onCancelImport: () => void;
}) {
  const { t, errorText, localizeText } = useLanguage();
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [source, setSource] = useState('');
  const [folderId, setFolderId] = useState(initialFolderId);
  const [imported, setImported] = useState<ImportedDocument>();
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const sourceInput = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const live = useRef(true);
  const fetchPending = useRef(false);
  useEffect(() => {
    live.current = true;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const element = dialogRef.current;
    element?.showModal(); sourceInput.current?.focus();
    return () => {
      live.current = false;
      element?.close();
      const target = opener?.isConnected && opener.getClientRects().length ? opener : document.querySelector<HTMLButtonElement>('.workspace-toolbar [aria-controls="library-panel"]');
      target?.focus({ preventScroll: true });
    };
  }, []);
  const busy = pending || fetching || importState.status !== 'idle';
  const missingFolder = folderId !== null && !folders.some(folder => folder.id === folderId);
  const link = pastedLink(source);
  const typed = !!(title || goal || source);
  const shownError = fetchError ?? error;
  async function importUrl(url: string, responseId?: string) {
    if (fetchPending.current) return;
    fetchPending.current = true; setFetching(true); setFetchError(null);
    try {
      const result = await bridge.fetchDocumentUrl(url, responseId);
      if (live.current) { setTitle(value => value && value !== imported?.title ? value : result.title); setSource(result.source); setImported(result); }
    } catch (cause) { if (live.current) setFetchError(errorText(cause, 'errors.documentImport')); }
    finally { fetchPending.current = false; if (live.current) setFetching(false); }
  }
  function editSource(value: string) {
    setSource(value); setFetchError(null);
    // Cleared text or a new link is different material: drop the previous origin and its title.
    if (imported && (!value.trim() || pastedLink(value))) {
      if (title === imported.title) setTitle('');
      setImported(undefined);
    }
  }
  function submit() {
    if (busy || !source.trim()) return;
    if (link) { void importUrl(link); return; }
    if (missingFolder) return;
    void onAdd({ title: (title.trim() || source.split(/\r?\n/).map(line => line.replace(/^\s*#+\s*/, '').trim()).find(Boolean) || t('document.newTitle')).slice(0, 160), goal, source, folderId,
      ...(imported ? { sourceUrl: imported.sourceUrl, ...(source === imported.source ? { webBlocks: imported.webBlocks } : {}) } : {}) });
  }
  return <dialog ref={dialogRef} className="document-dialog" aria-label={t('document.add')} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <form onSubmit={event => { event.preventDefault(); submit(); }}>
      <div className="panel-heading"><h2>{t('document.add')}</h2><button type="button" className="icon-button" disabled={busy} onClick={onClose} aria-label={t('document.closeAdd')}>×</button></div>
      <div className="file-choice">
        <button type="button" className="secondary-button" disabled={busy || missingFolder || typed} onClick={() => void onImport(folderId)}>{t('document.chooseFile')}</button>
        <span className="small-copy">{typed && !busy ? t('document.fileBlocked') : bridge.mode === 'desktop' ? '.pdf · .txt · .md' : '.txt · .md'}</span>
      </div>
      <ImportProgress state={importState} onCancel={onCancelImport} />
      <p className="add-divider"><span>{t('document.or')}</span></p>
      <label className="field-label">{t('document.source')}<textarea ref={sourceInput} lang="" className="source-input" value={source} maxLength={1_000_000} disabled={busy} onChange={event => editSource(event.target.value)} placeholder={t('document.sourcePlaceholder')} /></label>
      {link && !fetching && <p className="small-copy">{t('document.importDesktopHelp')} {t('document.shareHelp')}</p>}
      {fetching && <div className="shared-import-progress" role="status"><span>{t(/^https:\/\/chatgpt\.com\//i.test(link ?? imported?.sourceUrl ?? '') ? 'document.shareLoading' : 'document.fetching')}</span>{bridge.mode === 'desktop' && <button type="button" className="text-button" onClick={() => void bridge.cancelImport().catch(cause => setFetchError(errorText(cause)))}>{t('common.cancel')}</button>}</div>}
      {shownError && <p className="inline-error" role="alert">{localizeText(shownError)}</p>}
      {imported && <p className="imported-source" role="status">{t('document.imported', { url: imported.sourceUrl })}<br />{t(imported.webBlocks?.length ? source === imported.source ? 'document.webMediaImported' : 'document.webMediaEdited' : 'document.importedHelp')}</p>}
      {imported && (imported.sharedResponses?.length ?? 0) > 1 && <label className="field-label">{t('document.sharedResponse')}<select aria-label={t('document.sharedResponse')} value={imported.selectedResponseId ?? ''} disabled={busy} onChange={event => { if (event.target.value) void importUrl(imported.sourceUrl, event.target.value); }}><option value="">{t('document.chooseResponse')}</option>{imported.sharedResponses!.map((choice, index) => <option key={choice.id} value={choice.id}>{index + 1}. {choice.title} — {choice.preview.slice(0,60)}</option>)}</select></label>}
      {imported?.selectedResponseId && imported.webBlocks?.length && source === imported.source ? <details className="shared-source-preview"><summary>{t('document.sharePreview')}</summary><SourceExcerpt doc={{id:'shared-preview', source, webBlocks:imported.webBlocks}} start={0} text={source.slice(0,1600)} className="source-text" /></details> : null}
      <label className="field-label">{t('folder.heading')}<select aria-label={t('folder.heading')} value={folderId ?? ''} disabled={busy} onChange={event => setFolderId(event.target.value || null)}>
        <option value="">{t('folder.unfiled')}</option>
        {missingFolder && <option value={folderId!} disabled>{t('folder.deleted')}</option>}
        {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
      </select></label>
      {missingFolder && <p className="inline-error" role="alert">{t('document.importFolderMissing')}</p>}
      <details className="add-details"><summary>{t('document.details')}</summary>
        <label className="field-label">{t('document.title')} <span className="optional">{t('document.titleHelp')}</span><input value={title} maxLength={160} disabled={busy} onChange={event => setTitle(event.target.value)} placeholder={t('document.titlePlaceholder')} /></label>
        <label className="field-label">{t('document.goal')} <span className="optional">{t('common.optional')}</span><input value={goal} maxLength={1000} disabled={busy} onChange={event => setGoal(event.target.value)} placeholder={t('document.goalPlaceholder')} /></label>
      </details>
      <div className="dialog-footer"><span className="small-copy">{t('document.characterLimit', { count: source.length, max: 1_000_000 })} · {bridge.mode === 'browser' ? t('document.browserLimit', { max: 20 }) : t('document.localStorage')}</span><button className="primary-button" disabled={busy || !source.trim() || (!link && missingFolder)}>{fetching ? t('document.fetching') : link ? t('document.fetch') : pending ? t('common.saving') : t('document.addAndStudy')}</button></div>
    </form>
  </dialog>;
}
