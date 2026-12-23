import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { ChatGPTProvider } from '../../electron/chatgpt.js';

export const sseEvent = (event: unknown) => `data: ${JSON.stringify(event)}\n\n`;
export const completed = { type: 'response.completed', response: { status: 'completed' } };
export const delta = (text: string) => ({ type: 'response.output_text.delta', delta: text });
export function streamResponse(chunks: (string | Uint8Array)[], signal?: AbortSignal, ending: 'close' | 'error' | 'wait' = 'close', onWaitingRead?: () => void) {
  let index = 0, abort: (() => void) | undefined;
  const response = new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      abort = () => controller.error(signal?.reason ?? new Error('Synthetic cancellation'));
      if (signal?.aborted) abort();
      else signal?.addEventListener('abort', abort, { once: true });
    },
    pull(controller) {
      const chunk = chunks[index++];
      if (chunk !== undefined) { controller.enqueue(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk); return; }
      if (ending === 'wait') { onWaitingRead?.(); return; }
      if (abort) signal?.removeEventListener('abort', abort);
      if (ending === 'error') controller.error(new Error('SYNTHETIC_PRIVATE_STREAM_ERROR'));
      else controller.close();
    },
    cancel() { if (abort) signal?.removeEventListener('abort', abort); },
  // Disable prefetch: the latch fires only when a consumer actually calls read().
  }, { highWaterMark: 0 }), { headers: { 'content-type': 'text/event-stream' } });
  return response;
}

/** A fresh synthetic saved registration. No OAuth, OS protection, port, browser or real fetch is used. */
export async function chatgptStreamFixture() {
  const directory = await mkdtemp(join(tmpdir(), 'swallow-synthetic-stream-'));
  const key = randomBytes(32);
  const protection = {
    available: () => true,
    encrypt(text: string) {
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
      const bytes = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), bytes]);
    },
    decrypt(bytes: Buffer) {
      const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
      decipher.setAuthTag(bytes.subarray(12, 28));
      return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
    },
  };
  await writeFile(join(directory, 'credentials.enc'), protection.encrypt(JSON.stringify({ version: 1,
    hostId: 'urn:uuid:' + randomUUID(), activeId: 'synthetic-account', welcomed: true,
    accounts: [{ id: 'synthetic-account', clientId: 'oaiapp_synthetic_stream', subject: 'synthetic-user', tokens: {
      access: 'SYNTHETIC_ACCESS_ONLY', id: 'SYNTHETIC_SAVED_ID_ONLY', expiresAt: Date.now() + 3_600_000,
      scopes: ['chatgpt.tokens.use.direct'],
    } }],
  })), { mode: 0o600 });
  type Factory = (body: Record<string, any>, signal?: AbortSignal) => Response | Promise<Response>;
  let factory: Factory = (_body, signal) => streamResponse([sseEvent(delta('synthetic result')), sseEvent(completed)], signal);
  const responses: Response[] = [], requests: Record<string, any>[] = [];
  const provider = new ChatGPTProvider({ directory, protection,
    openExternal: async () => { throw new Error('Synthetic stream tests never open a browser'); },
    fetcher: async (url, init) => {
      if (String(url) === 'https://api.openai.com/v1/models') return new Response(JSON.stringify({ models: [{ slug: 'synthetic-model', display_name: 'Synthetic fixture', visibility: 'list' }] }));
      if (String(url) !== 'https://api.openai.com/v1/responses') throw new Error('Unexpected synthetic transport URL');
      const body = JSON.parse(String(init?.body)); requests.push(body);
      const response = await factory(body, init?.signal ?? undefined); responses.push(response); return response;
    },
  });
  return { provider, directory, requests, responses,
    setResponse(value: Factory) { factory = value; },
    async ready() { await provider.initialize(); await provider.refresh(); },
    async close() { provider.dispose(); await rm(directory, { recursive: true, force: true }); },
  };
}
