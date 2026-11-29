import type { ImportedDocument, SharedResponseChoice, WebBlock } from '../src/shared/types.js';
import type { RichNode } from '../src/shared/types.js';
import { validateWebBlocks } from '../src/learning/web-source.js';
import { documentTitle, requireDocumentSource } from './html-document.js';
import { PublicError } from '../src/shared/public-errors.js';

export function chatGPTShareUrl(input: unknown): string {
  if (typeof input !== 'string' || input.length > 4096 || /[\u0000-\u0020\u007f]/.test(input.trim())) throw new PublicError('public.shareUrl');
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw new PublicError('public.shareUrl'); }
  if (url.protocol !== 'https:' || url.hostname !== 'chatgpt.com' || url.port || url.username || url.password
    || !/^\/(?:s\/t_[a-zA-Z0-9_-]{8,128}|share\/[a-zA-Z0-9_-]{8,128})\/?$/.test(url.pathname)) throw new PublicError('public.shareUrl');
  url.search = ''; url.hash = '';
  return url.href;
}
export function isChatGPTUrl(input: unknown): boolean {
  try { return typeof input === 'string' && new URL(input.trim()).hostname === 'chatgpt.com'; } catch { return false; }
}
export function allowedSharedResource(input: string, method: string): boolean {
  if (!['GET','HEAD'].includes(method)) return false;
  try {
    const url = new URL(input);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
      (url.hostname === 'chatgpt.com' || url.hostname === 'cdn.oaistatic.com' || url.hostname === 'cdn.openai.com' || url.hostname === 'cdn.platform.openai.com'
        || url.hostname === 'www.oaiusercontent.com' || url.hostname.endsWith('.oaiusercontent.com'));
  } catch { return false; }
}
export interface SharedResponseCapture {
  unavailableReason?: 'deleted';
  failureReason?: 'size' | 'unsupported';
  signature?: string;
  pending?: boolean;
  choices: SharedResponseChoice[];
  selectedId?: string;
  blocks: { text: string; tree?: RichNode; width?: number; height?: number }[];
}
export function sharedResponseDocument(url: string, capture: SharedResponseCapture): ImportedDocument {
  if (capture.unavailableReason === 'deleted') throw new PublicError('public.shareDeleted');
  if (capture.failureReason === 'size') throw new PublicError('public.shareTooLarge');
  if (capture.failureReason) throw new PublicError('public.shareUnavailable');
  if (!capture.choices.length || capture.choices.length > 100) throw new PublicError('public.shareUnavailable');
  const sharedResponses = capture.choices.map(choice => {
    if (typeof choice.id !== 'string' || !/^[\w:-]{1,200}$/.test(choice.id) || typeof choice.preview !== 'string') throw new PublicError('public.shareUnavailable');
    return { id: choice.id, title: documentTitle(choice.title, 'ChatGPT'), preview: choice.preview.slice(0,240) };
  });
  if (new Set(sharedResponses.map(choice => choice.id)).size !== sharedResponses.length) throw new PublicError('public.shareUnavailable');
  if (!capture.selectedId) {
    if (sharedResponses.length < 2) throw new PublicError('public.shareUnavailable');
    return { title: 'ChatGPT', source: '', sourceUrl: url, sharedResponses };
  }
  const selected = sharedResponses.find(choice => choice.id === capture.selectedId);
  if (!selected || !Array.isArray(capture.blocks) || capture.blocks.length > 2000) throw new PublicError('public.shareUnavailable');
  let source = '';
  const webBlocks: WebBlock[] = [];
  for (const block of capture.blocks) {
    if (typeof block.text !== 'string') throw new PublicError('public.shareUnavailable');
    const text = block.text.trim();
    if (!text) continue;
    if (source) source += '\n\n';
    const start = source.length;
    source += text;
    if (source.length > 1_000_000) throw new PublicError('public.shareTooLarge');
    if (block.tree) webBlocks.push({ kind: 'rich', start, end: source.length, text, tree: block.tree, width: block.width!, height: block.height! });
  }
  requireDocumentSource(source);
  return { title: selected.title, source, sourceUrl: url, webBlocks: validateWebBlocks(webBlocks, source), sharedResponses, selectedResponseId: selected.id };
}
