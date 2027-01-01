import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { AppService } from '../electron/app-service.js';
import { CompatibleTranslation } from '../electron/compatible-translation.js';
import { LibraryStore } from '../electron/library.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});
const protection = {
  available: () => true, encrypt: vi.fn(() => Buffer.from('sealed')),
  decrypt: vi.fn(() => 'fixture-value'),
};

async function setup() {
  const requests: string[] = [], bodies: string[] = [];
  let mode = 'normal';
  const server = createServer(async (req, res) => {
    requests.push(req.method + ' ' + req.url);
    if (mode === 'redirect') return res.writeHead(307, { Location: '/other' }).end();
    if (mode === 'denied' || req.headers.authorization !== 'Bearer fixture-value')
      return res.writeHead(401).end('fixture-value');
    if (req.url === '/v1/models') return res.end(JSON.stringify({ data: mode === 'empty' ? [] :
      [{ id: 'first' }, { id: 'selected' }, { id: 'fixture-value' }] }));
    let body = '';
    for await (const chunk of req) body += chunk;
    bodies.push(body);
    if (mode === 'wait') return;
    const { source } = JSON.parse(JSON.parse(body).messages[1].content);
    const translation = source.replace('The request took ', '요청에 ').replace(/\.$/, '가 걸렸습니다.');
    const content = JSON.stringify(mode === 'invalid' ? { translation, extra: true } : { translation });
    res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  cleanups.push(() => { server.close(); server.closeAllConnections(); });
  const address = server.address();
  if (!address || typeof address === 'string') throw Error();
  const base = 'http://127.0.0.1:' + address.port + '/v1';
  const dir = await mkdtemp(join(tmpdir(), 'swallow-server-'));
  cleanups.push(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'library.json');
  const store = new LibraryStore(file);
  const service = new AppService(store, undefined, undefined, undefined, protection);
  cleanups.push(() => service.dispose());
  await service.initialize();
  await service.addDocument({ title: 'Timing', source: 'The request took 12 ms.', goal: '' });
  const id = service.getState().library.activeDocumentId!;
  const connect = async () => {
    await service.connectTranslationServer(base + '/', 'fixture-value');
    const state = service.getState().translationServer!;
    expect(state.models).toEqual(['first', 'selected']);
    expect(state.selected).toBe('');
    expect(() => service.selectTranslationServerModel(state.revision, 'unknown')).toThrow();
    service.selectTranslationServerModel(state.revision, 'selected');
    return service.getState().translationServer!.revision;
  };
  const translate = (revision: string) => service.translateDocument(id, 'ko', 'document', undefined, undefined, revision);
  return { service, store, base, file, connect, requests, bodies, translate, setMode: (value: string) => { mode = value; } };
}

it('선택한 번역 모델로만 전송하고 12 ms가 보존된 초안을 다시 읽는다', async () => {
  const { service, connect, translate, file, requests, bodies } = await setup();
  const revision = await connect();
  await translate(revision);
  await translate(revision);
  expect(requests).toEqual(['GET /v1/models', 'POST /v1/chat/completions']);
  expect(JSON.parse(bodies[0]!)).toMatchObject({ model: 'selected', messages: [{ role: 'system' }, { role: 'user' }],
    response_format: { type: 'json_schema', json_schema: { strict: true, schema: { required: ['translation'], additionalProperties: false } } } });
  expect(protection.encrypt).toHaveBeenCalledWith('fixture-value');
  expect(protection.decrypt).toHaveBeenCalledWith(Buffer.from('sealed'));
  expect(JSON.stringify(service.getState())).not.toContain('fixture-value');
  service.disconnectTranslationServer();
  await expect(translate(revision)).rejects.toMatchObject({ code: 'public.translationContext' });
  const store = new LibraryStore(file);
  cleanups.push(() => store.close());
  const library = await store.load();
  expect(JSON.stringify(library)).not.toMatch(/fixture-value|127\.0\.0\.1/);
  const doc = library.documents[0]!;
  expect(doc.translations).toBeUndefined();
  expect(doc.serverDrafts?.translations?.[doc.units[0]!.id]?.ko).toMatchObject({
    sourceText: 'The request took 12 ms.', text: '요청에 12 ms가 걸렸습니다.',
    identity: { providerId: 'compatible', upstreamModelId: 'selected' },
  });
});

it('인증 실패, 목록 오류, 리디렉션을 구별하고 실패 시 원문을 보내지 않는다', async () => {
  const { service, base, requests, setMode } = await setup();
  for (const [mode, code] of [['denied', 'public.serverAuth'], ['redirect', 'public.serverConnection'], ['empty', 'public.serverModels']] as const) {
    setMode(mode);
    await expect(service.connectTranslationServer(base, 'fixture-value')).rejects.toMatchObject({ code });
    expect(service.getState().translationServer).toBeUndefined();
  }
  expect(requests).toEqual(Array(3).fill('GET /v1/models'));
});

it('이전 연결, 잘못된 응답, 취소된 요청은 저장하지 않는다', async () => {
  const { service, connect, translate, setMode, bodies } = await setup();
  const old = await connect();
  service.disconnectTranslationServer();
  const current = await connect();
  await expect(translate(old)).rejects.toMatchObject({ code: 'public.translationContext' });
  setMode('invalid');
  await expect(translate(current)).rejects.toMatchObject({ code: 'public.translationResponse' });
  setMode('wait');
  const result = translate(current).catch(error => error);
  await vi.waitFor(() => expect(bodies.length).toBe(2));
  expect(() => service.disconnectTranslationServer()).toThrow();
  service.cancelRequest();
  expect(await result).toMatchObject({ code: 'public.translationCancelled' });
  expect(service.getState().library.documents[0]!.serverDrafts).toBeUndefined();
});

it('잘못된 주소와 보호 불가능한 키는 요청 전에 거부한다', async () => {
  const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('unexpected'));
  for (const url of ['http://example.com/v1', 'http://user@127.0.0.1/v1', 'https://example.com/v1?key=test', 'https://example.com/']) {
    await expect(CompatibleTranslation.connect(url, '', protection)).rejects.toMatchObject({ code: 'public.serverUrl' });
  }
  await expect(CompatibleTranslation.connect('https://example.com/v1', 'fixture-value',
    { ...protection, available: () => false })).rejects.toMatchObject({ code: 'public.serverStorage' });
  expect(network).not.toHaveBeenCalled();
});

it('번역 중 인증 만료 또는 저장 실패 시 원문과 기존 자료를 유지한다', async () => {
  const { service, connect, translate, store, requests, setMode } = await setup();
  const revision = await connect();
  const initial = service.getState().library;
  setMode('denied');
  await expect(translate(revision)).rejects.toMatchObject({ code: 'public.serverAuth' });
  expect(JSON.stringify(service.getState())).not.toContain('fixture-value');
  setMode('normal');
  vi.spyOn(store, 'update').mockRejectedValueOnce(new Error('disk full'));
  await expect(translate(revision)).rejects.toMatchObject({ code: 'public.translationSave' });
  expect(service.getState().library).toEqual(initial);
  expect(requests).toEqual(['GET /v1/models', 'POST /v1/chat/completions', 'POST /v1/chat/completions']);
});

it('시간 초과는 인증 실패와 구별하고 연결 정보를 남기지 않는다', async () => {
  const { service, base } = await setup();
  vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(AbortSignal.abort());
  await expect(service.connectTranslationServer(base, '')).rejects.toMatchObject({ code: 'public.serverConnection' });
  expect(service.getState().translationServer).toBeUndefined();
});
