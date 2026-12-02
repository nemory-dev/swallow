import { useEffect, useRef, useState } from 'react';
import type { LearningFolder, PdfImportState, SwallowBridge } from '../shared/types.js';
import { useLanguage } from './LanguageContext.js';

export function FileImportDialog({ folders, initialFolderId, mode, pending, importState, error, onClose, onImport, onCancelImport }: {
  folders: LearningFolder[]; initialFolderId: string | null; mode: SwallowBridge['mode']; pending: boolean;
  importState: PdfImportState; error: string | null; onClose: () => void;
  onImport: (folderId: string | null) => Promise<void>; onCancelImport: () => void;
}) {
  const { t, localizeText } = useLanguage();
  const [folderId, setFolderId] = useState(initialFolderId);
  const dialog = useRef<HTMLDialogElement>(null), select = useRef<HTMLSelectElement>(null);
  const missingFolder = folderId !== null && !folders.some(folder => folder.id === folderId);
  const busy = pending || importState.status !== 'idle';
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const element = dialog.current;
    element?.showModal(); select.current?.focus();
    return () => {
      element?.close();
      const target = opener?.isConnected && opener.getClientRects().length ? opener : document.querySelector<HTMLButtonElement>('.workspace-toolbar [aria-controls="library-panel"]');
      target?.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={dialog} className="folder-dialog file-import-dialog" aria-label={t('document.importTitle')} onCancel={event => { if (busy) event.preventDefault(); else onClose(); }}>
    <form onSubmit={event => { event.preventDefault(); if (!busy && !missingFolder) void onImport(folderId); }}>
      <div className="panel-heading"><h2>{t('document.importTitle')}</h2><button type="button" className="icon-button" aria-label={t('document.closeImport')} disabled={busy} onClick={onClose}>×</button></div>
      <p className="small-copy">{t('document.importFolderHelp')}</p>
      <label className="field-label">{t('folder.heading')}<select ref={select} aria-label={t('folder.heading')} value={folderId ?? ''} disabled={busy} onChange={event => setFolderId(event.target.value || null)}>
        <option value="">{t('folder.unfiled')}</option>
        {missingFolder && <option value={folderId!} disabled>{t('folder.deleted')}</option>}
        {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
      </select></label>
      {folders.length === 0 && <p className="small-copy">{t('document.importNoFolders')}</p>}
      {missingFolder && <p className="inline-error" role="alert">{t('document.importFolderMissing')}</p>}
      {error && <p className="inline-error" role="alert">{localizeText(error)}</p>}
      {importState.status !== 'idle' && <p className="small-copy" role="status">{localizeText(importState.message)}{importState.status === 'importing' && <button type="button" className="text-button" onClick={onCancelImport}>{t('document.cancelImport')}</button>}</p>}
      <div className="folder-dialog-footer"><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>{t('common.cancel')}</button><button className="primary-button" disabled={busy || missingFolder}>{t('document.chooseFile')}</button></div>
      <p className="small-copy">{mode === 'desktop' ? '.pdf · .txt · .md' : '.txt · .md'}</p>
    </form>
  </dialog>;
}
