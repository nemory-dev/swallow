import { createHash, randomUUID } from 'node:crypto';
import { PublicError } from '../src/shared/public-errors.js';
import type { CoachRequest, TranslationServer } from '../src/shared/types.js';
import { readLimited, type Protection } from './chatgpt-auth.js';

function endpoint(value: unknown) {
  try {
    if (typeof value !== 'string' || value.length > 512 || /[\s\\?#@]/.test(value)) throw Error();
    const url = new URL(value);
    const local = ['127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw Error();
    if (!url.pathname.match(/\/v1\/?$/)) throw Error();
    return url.href.replace(/\/$/, '');
  } catch { throw new PublicError('public.serverUrl'); }
}

/** One explicit, translation-only connection. Never register these IDs as study models. */
export class CompatibleTranslation {
  private constructor(readonly baseUrl: string, private readonly protection: Protection,
    private readonly encrypted: Buffer | null) {}

  static async connect(base: string, key: string, protection: Protection) {
    const url = endpoint(base);
    if (typeof key !== 'string' || !/^[!-~]{0,4096}$/.test(key)) throw new PublicError('public.serverAuth');
    let encrypted = null;
    if (key) {
      try {
        if (!await protection.available()) throw Error();
        encrypted = await protection.encrypt(key);
      } catch { throw new PublicError('public.serverStorage'); }
    }
    const provider = new CompatibleTranslation(url, protection, encrypted);
    const { data } = await provider.request('/models');
    if (!Array.isArray(data)) throw new PublicError('public.serverModels');
    const models = [...new Set<string>(data.map(item => item?.id).filter(id =>
      typeof id === 'string' && /^[^\s\p{C}]{1,200}$/u.test(id) && id.length <= 200 && (!key || !id.includes(key))))];
    if (!models.length) throw new PublicError('public.serverModels');
    const state: TranslationServer = { baseUrl: url, models, selected: '', revision: randomUUID() };
    return { provider, state };
  }

  get connectionId() { return 'compatible:' + createHash('sha256').update(this.baseUrl).digest('hex'); }

  private async request(path: '/models' | '/chat/completions', body?: string, signal?: AbortSignal) {
    const headers: Record<string, string> = {};
    if (body) headers['Content-Type'] = 'application/json';
    if (this.encrypted) {
      try { headers.Authorization = 'Bearer ' + await this.protection.decrypt(this.encrypted); }
      catch { throw new PublicError('public.serverStorage'); }
    }
    const timeout = AbortSignal.timeout(body ? 180_000 : 15_000);
    try {
      const response = await fetch(this.baseUrl + path, {
        method: body ? 'POST' : 'GET', headers, body, redirect: 'error', credentials: 'omit',
        signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      });
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 401 || response.status === 403) throw new PublicError('public.serverAuth');
        throw new PublicError('public.serverConnection');
      }
      const raw = await readLimited(response);
      try {
        const result = JSON.parse(raw);
        if (!result || typeof result !== 'object') throw Error();
        return result;
      } catch { throw new PublicError(body ? 'public.translationResponse' : 'public.serverModels'); }
    } catch (error) {
      if (error instanceof PublicError && error.code !== 'public.chatgptResponse') throw error;
      throw new PublicError('public.serverConnection');
    }
  }

  async streamResponse({ model, input, responseSchema, signal, onDelta }: CoachRequest) {
    if (!Array.isArray(input) || !responseSchema) throw new PublicError('public.translationInvalid');
    const result = await this.request('/chat/completions', JSON.stringify({
      model, stream: false,
      messages: input.map(({ role, content }) => ({ role: role === 'developer' ? 'system' : role, content })),
      response_format: { type: 'json_schema', json_schema: { name: 'translation', strict: true, schema: responseSchema } },
    }), signal);
    const choice = result.choices?.[0], text = choice?.message?.content;
    if (typeof text !== 'string' || choice.message.refusal || (choice.finish_reason && choice.finish_reason !== 'stop'))
      throw new PublicError('public.translationResponse');
    onDelta?.(text);
    return { text };
  }
}
