import { BrowserWindow, session } from 'electron';
import { setTimeout as delay } from 'node:timers/promises';
import { RICH_ATTRIBUTES, RICH_STYLE_PROPERTIES, RICH_TAGS } from '../src/learning/rich-source.js';
import { PublicError } from '../src/shared/public-errors.js';
import { allowedSharedResource, chatGPTShareUrl, sharedResponseDocument, type SharedResponseCapture } from './shared-response.js';
import { captureSharedResponse } from './shared-response-dom.js';
import type { ImportedDocument } from '../src/shared/types.js';

/** Loads only public sharing pages in an ephemeral sandbox, without any preload or account session. */
export async function fetchChatGPTShare(input: unknown, responseId?: unknown, signal?: AbortSignal): Promise<ImportedDocument> {
  const url = chatGPTShareUrl(input);
  if (responseId !== undefined && (typeof responseId !== 'string' || !/^[\w:-]{1,200}$/.test(responseId))) throw new PublicError('public.shareUnavailable');
  if (signal?.aborted) throw new PublicError('public.shareCancelled');
  const isolated = session.fromPartition('swallow-public-share', { cache: false });
  await isolated.clearStorageData();
  if (signal?.aborted) throw new PublicError('public.shareCancelled');
  isolated.setPermissionRequestHandler((_contents,_permission,callback) => callback(false));
  isolated.setPermissionCheckHandler(() => false);
  isolated.setDevicePermissionHandler(() => false);
  const denyDownload = (event: Electron.Event) => event.preventDefault();
  isolated.on('will-download',denyDownload);
  const requests = new Set<number>();
  isolated.webRequest.onBeforeRequest((details,callback) => {
    const allowed = allowedSharedResource(details.url,details.method);
    if (allowed) requests.add(details.id);
    callback({cancel: !allowed});
  });
  isolated.webRequest.onCompleted(details => { requests.delete(details.id); });
  isolated.webRequest.onErrorOccurred(details => { requests.delete(details.id); });
  const reader = new BrowserWindow({ show:false, width:1200, height:900, webPreferences: {
    session:isolated, sandbox:true, contextIsolation:true, nodeIntegration:false, webSecurity:true, backgroundThrottling:false,
    spellcheck:false, navigateOnDragDrop:false,
  }});
  reader.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  reader.webContents.on('will-navigate',(event,next) => { if (next !== url) event.preventDefault(); });
  reader.webContents.on('will-redirect',(event,next) => { if (next !== url) event.preventDefault(); });
  reader.webContents.on('will-attach-webview',event => event.preventDefault());
  const timeout = AbortSignal.timeout(60_000);
  const abortSignal = signal ? AbortSignal.any([signal,timeout]) : timeout;
  let abort: () => void = () => {};
  const cancelled = new Promise<never>((_resolve,reject) => {
    abort = () => { if (!reader.isDestroyed()) reader.destroy(); reject(new PublicError(signal?.aborted ? 'public.shareCancelled' : 'public.shareTimeout')); };
    abortSignal.addEventListener('abort',abort,{once:true});
    if (abortSignal.aborted) abort();
  });
  const options = {responseId:responseId as string|undefined, capture:false, tags:RICH_TAGS,attributes:RICH_ATTRIBUTES,styles:RICH_STYLE_PROPERTIES};
  const inspect = (capture:boolean) => reader.webContents.executeJavaScript(`(${captureSharedResponse.toString()})(${JSON.stringify({...options,capture})})`) as Promise<SharedResponseCapture>;
  async function capture() {
    abortSignal.throwIfAborted();
    await reader.loadURL(url);
    let previous = '', stable = 0;
    for (;;) {
      abortSignal.throwIfAborted();
      const summary = await inspect(false);
      if (summary.unavailableReason || summary.failureReason) return sharedResponseDocument(url,summary);
      const signature = summary.signature ?? JSON.stringify(summary.choices);
      const ready = !summary.pending && requests.size === 0 && summary.choices.length > 0 && summary.choices.every(choice=>choice.preview.trim());
      stable = ready && signature === previous ? stable + 1 : 0;
      previous = signature;
      if (stable >= 6) {
        await reader.webContents.executeJavaScript('document.fonts.ready.then(() => undefined)');
        const result = await inspect(true);
        // The response identity must still be the one displayed in the chooser.
        if (responseId && result.selectedId !== responseId) throw new PublicError('public.shareUnavailable');
        return sharedResponseDocument(url,result);
      }
      await delay(500,undefined,{signal:abortSignal});
    }
  }
  try { return await Promise.race([capture(),cancelled]); }
  catch(error) {
    if (signal?.aborted) throw new PublicError('public.shareCancelled');
    if (timeout.aborted) throw new PublicError('public.shareTimeout');
    if (error instanceof PublicError) throw error;
    if (error instanceof Error && /share-size|제한|1,000,000/.test(error.message)) throw new PublicError('public.shareTooLarge');
    throw new PublicError('public.shareUnavailable');
  } finally {
    abortSignal.removeEventListener('abort',abort);
    if (!reader.isDestroyed()) reader.destroy();
    isolated.removeListener('will-download',denyDownload);
    isolated.webRequest.onBeforeRequest((_details,callback) => callback({cancel:true}));
    isolated.webRequest.onCompleted(null);
    isolated.webRequest.onErrorOccurred(null);
    await isolated.clearStorageData();
    await isolated.closeAllConnections();
  }
}
