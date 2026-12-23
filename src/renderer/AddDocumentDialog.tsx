import { useLanguage } from './LanguageContext.js';
import { useEffect, useRef, useState } from 'react';
import type { AddDocumentInput, ImportedDocument, SwallowBridge } from '../shared/types.js';
import { SourceExcerpt } from './SourceExcerpt.js';

export function AddDocumentDialog({ bridge, onClose, onFile, onAdd, pending, error, folderName }: {
  bridge: SwallowBridge; onClose: () => void; onAdd: (input: AddDocumentInput) => Promise<boolean>; pending: boolean; error: string | null;
  folderName: string; onFile: () => void;
}) {
  const { t, errorText, localizeText } = useLanguage();
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [source, setSource] = useState('');
  const [url, setUrl] = useState('');
  const [imported, setImported] = useState<ImportedDocument>();
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const urlInput = useRef<HTMLInputElement>(null);
  const sourceInput = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const live = useRef(true);
  const fetchPending = useRef(false);
  useEffect(() => { live.current = true; dialogRef.current?.showModal(); return () => { live.current = false; }; }, []);
  const busy = pending || fetching;
  const sharedLink = /^https:\/\/chatgpt\.com\//i.test(url.trim());
  async function importUrl(responseId?: string) {
    if (fetchPending.current) return;
    if (!responseId && source.trim() && !window.confirm(t('document.replaceConfirm'))) return;
    fetchPending.current = true; setFetching(true); setFetchError(null);
    try {
      const result = await bridge.fetchDocumentUrl(responseId && imported ? imported.sourceUrl : url.trim(), responseId);
      if (live.current) { setTitle(result.title); setSource(result.source); setImported(result); }
    } catch (cause) { if (live.current) setFetchError(errorText(cause, 'errors.documentImport')); }
    finally { fetchPending.current = false; if (live.current) setFetching(false); }
  }
  return <dialog ref={dialogRef} className="document-dialog" onCancel={event => { if (busy) event.preventDefault(); else onClose(); }}>
    <form onSubmit={event => { event.preventDefault(); if (!busy) void onAdd({ title: (title.trim() || source.split(/\r?\n/).map(line => line.replace(/^\s*#+\s*/, '').trim()).find(Boolean) || t('document.newTitle')).slice(0, 160), goal, source,
      ...(imported ? { sourceUrl: imported.sourceUrl, ...(source === imported.source ? { webBlocks: imported.webBlocks } : {}) } : {}) }); }}>
      <div className="panel-heading"><h2>{t('document.add')}</h2><button type="button" className="icon-button" disabled={busy} onClick={onClose} aria-label={t('document.closeAdd')}>×</button></div>
      <div className="study-actions import-choices">
        <button type="button" className="secondary-button" disabled={busy || !!(title || goal || source || url)} onClick={onFile}>
          {t(bridge.mode === 'desktop' ? 'study.importFiles' : 'study.importText')}
        </button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => sourceInput.current?.focus()}>{t('read.text')}</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => urlInput.current?.focus()}>{t('read.link')}</button>
      </div>
      <p className="small-copy">{t('document.location', { name: folderName })}</p>
      <label className="field-label">{t('document.url')} <span className="optional">{t('common.optional')}</span><div className="url-input-row"><input ref={urlInput} type="url" aria-label={t('document.url')} value={url} maxLength={4096} disabled={busy} onChange={event => setUrl(event.target.value)} placeholder="https://react.dev/learn" /><button type="button" className="secondary-button" disabled={busy || !url.trim()} onClick={() => void importUrl()}>{fetching ? t('document.fetching') : t('document.fetch')}</button></div></label>
      <p className="small-copy">{t('document.importDesktopHelp')}</p>
      <p className="small-copy">{t('document.shareHelp')}</p>
      {fetching && <div className="shared-import-progress" role="status"><span>{t(sharedLink ? 'document.shareLoading' : 'document.fetching')}</span>{bridge.mode === 'desktop' && <button type="button" className="text-button" onClick={() => void bridge.cancelImport().catch(cause => setFetchError(errorText(cause)))}>{t('common.cancel')}</button>}</div>}
      {(error || fetchError) && <p className="inline-error" role="alert">{(fetchError ?? error) ? localizeText((fetchError ?? error)!) : null}</p>}
      {imported && <p className="imported-source" role="status">{t('document.imported', { url: imported.sourceUrl })}<br />{t(imported.webBlocks?.length ? source === imported.source ? 'document.webMediaImported' : 'document.webMediaEdited' : 'document.importedHelp')}</p>}
      {imported && (imported.sharedResponses?.length ?? 0) > 1 && <label className="field-label">{t('document.sharedResponse')}<select aria-label={t('document.sharedResponse')} value={imported.selectedResponseId ?? ''} disabled={busy} onChange={event => { if (event.target.value) void importUrl(event.target.value); }}><option value="">{t('document.chooseResponse')}</option>{imported.sharedResponses!.map((choice, index) => <option key={choice.id} value={choice.id}>{index + 1}. {choice.title} — {choice.preview.slice(0,60)}</option>)}</select></label>}
      {imported?.selectedResponseId && imported.webBlocks?.length && source === imported.source ? <details className="shared-source-preview"><summary>{t('document.sharePreview')}</summary><SourceExcerpt doc={{id:'shared-preview', source, webBlocks:imported.webBlocks}} start={0} text={source.slice(0,1600)} className="source-text" /></details> : null}
      <label className="field-label">{t('document.title')} <span className="optional">{t('document.titleHelp')}</span><input value={title} maxLength={160} disabled={busy} onChange={event => setTitle(event.target.value)} placeholder={t('document.titlePlaceholder')} /></label>
      <label className="field-label">{t('document.goal')} <span className="optional">{t('common.optional')}</span><input value={goal} maxLength={1000} disabled={busy} onChange={event => setGoal(event.target.value)} placeholder={t('document.goalPlaceholder')} /></label>
      <label className="field-label">{t('document.source')}<textarea ref={sourceInput} lang="" className="source-input" value={source} maxLength={1_000_000} required disabled={busy} onChange={event => setSource(event.target.value)} placeholder={t('document.sourcePlaceholder')} /></label>
      <div className="dialog-footer"><span className="small-copy">{t('document.characterLimit', { count: source.length, max: 1_000_000 })} · {bridge.mode === 'browser' ? t('document.browserLimit', { max: 20 }) : t('document.localStorage')}</span><button className="primary-button" disabled={busy || !source.trim()}>{pending ? t('common.saving') : t('document.addAndStudy')}</button></div>
    </form>
  </dialog>;
}
