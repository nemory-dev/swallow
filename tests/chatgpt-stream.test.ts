import { afterEach, describe, expect, it, vi } from 'vitest';
import { setTimeout as delay } from 'node:timers/promises';
import { join } from 'node:path';
import { AppService } from '../electron/app-service.js';
import { LibraryStore } from '../electron/library.js';
import { toPublicError } from '../src/shared/public-errors.js';
import { chatgptStreamFixture, streamResponse, sseEvent, completed, delta } from './helpers/chatgpt-stream.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); });
const good = (signal?: AbortSignal) => streamResponse([sseEvent(delta('정상 합성 결과')), sseEvent(completed)], signal);
const failures: [string, () => string[]][] = [
  ...['response.incomplete', 'response.refusal.delta', 'response.refusal.done'].map(type => [type, () => [sseEvent(delta('partial')), sseEvent({ type })]] as [string, () => string[]]),
  ['malformed-json', () => ['data: {invalid:SYNTHETIC_PRIVATE}\n\n']],
  ['null-event', () => [sseEvent(null)]],
  ['scalar-event', () => [sseEvent('SYNTHETIC_PRIVATE')]],
  ['invalid-delta', () => [sseEvent({ type: 'response.output_text.delta', delta: 42 })]],
  ['invalid-completion-status', () => [sseEvent(delta('partial')), sseEvent({ type: 'response.completed', response: { status: 'in_progress' } })]],
  ['missing-completion-object', () => [sseEvent(delta('partial')), sseEvent({ type: 'response.completed' })]],
  ['empty-output', () => [sseEvent(delta(' \n ')), sseEvent(completed)]],
  ['output-limit', () => [sseEvent(delta('x'.repeat(30_001))), sseEvent(completed)]],
  ['pending-limit', () => [':' + 'x'.repeat(1_000_001)]],
  ['wire-limit', () => Array.from({ length: 9 }, () => ':' + 'x'.repeat(250_000) + '\n\n')],
  ['truncated-frame', () => [sseEvent(delta('partial')), 'data: {"type":"response.completed"']],
  ['done-without-completion', () => [sseEvent(delta('partial')), 'data: [DONE]\n\n']],
  ['accumulated-output-limit', () => [sseEvent(delta('x'.repeat(15_000))), sseEvent(delta('x'.repeat(15_001))), sseEvent(completed)]],
  ['response-failed', () => [sseEvent({ type: 'response.failed', response: { error: { code: 'synthetic_failure', message: 'SYNTHETIC_PRIVATE' } } })]],
  ['error-event', () => [sseEvent({ type: 'error', error: { code: 'synthetic_failure', message: 'SYNTHETIC_PRIVATE' } })]],
];

describe('ChatGPT 스트림 오류 경계와 복구', () => {
  it('이미 취소된 signal로 만든 합성 스트림도 read를 즉시 거부한다', async () => {
    const controller = new AbortController(); controller.abort();
    const reader = streamResponse([], controller.signal, 'wait').body!.getReader();
    try { await expect(Promise.race([reader.read(), delay(30, 'read did not abort')])).rejects.toMatchObject({ name: 'AbortError' }); }
    finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  });
  it.each(failures)('%s를 거부하고 reader/요청 잠금을 해제해 정상 재요청한다', async (_name, chunks) => {
    const fixture = await chatgptStreamFixture(); cleanups.push(() => fixture.close()); await fixture.ready();
    fixture.setResponse((_body, signal) => streamResponse(chunks(), signal));
    const request = { model: fixture.provider.state.models[0]!.slug, input: '합성 원문' };
    await expect(fixture.provider.streamResponse(request)).rejects.toMatchObject({ code: 'public.chatgptResponse' });
    expect(fixture.provider.state.status).toBe('error'); expect(fixture.responses.at(-1)!.body!.locked).toBe(false);
    expect(JSON.stringify(fixture.provider.state)).not.toMatch(/SYNTHETIC_PRIVATE|SYNTHETIC_ACCESS_ONLY|SYNTHETIC_SAVED_ID_ONLY/);
    fixture.setResponse((_body, signal) => good(signal));
    await fixture.provider.refresh(); expect(fixture.provider.state.diagnostic).toBeUndefined();
    await expect(fixture.provider.streamResponse(request)).resolves.toEqual({ text: '정상 합성 결과' });
  });
  it('사용자 메시지의 JPEG 한 장만 공식 이미지 입력으로 보내고 외부 주소·다른 형식은 거절한다', async () => {
    const fixture = await chatgptStreamFixture(); cleanups.push(() => fixture.close()); await fixture.ready();
    fixture.setResponse((_body, signal) => good(signal));
    const model = fixture.provider.state.models[0]!.slug;
    const ask = (image_url: string, role: 'user' | 'developer' = 'user') => fixture.provider.streamResponse({ model, input: [{ role, content: [{ type: 'input_text', text: '그림 질문' }, { type: 'input_image', image_url, detail: 'high' }] }] as never });
    const jpeg = 'data:image/jpeg;base64,' + '/9j/'.repeat(40_000);
    await expect(ask(jpeg)).resolves.toEqual({ text: '정상 합성 결과' });
    expect(fixture.requests.at(-1)!.input[0].content[1]).toEqual({ type: 'input_image', image_url: jpeg, detail: 'high' });
    const sent = fixture.requests.length;
    for (const bad of ['https://example.com/a.jpg', 'data:image/svg+xml;base64,AAAA', 'data:image/jpeg;base64,' + 'A'.repeat(8_000_000)]) await expect(ask(bad)).rejects.toMatchObject({ code: 'public.chatgptResponse' });
    await expect(ask(jpeg, 'developer')).rejects.toMatchObject({ code: 'public.chatgptResponse' });
    expect(fixture.requests).toHaveLength(sent);
  });
  it('출력 30000 UTF-16 code units의 정상 경계를 허용한다', async () => {
    const fixture = await chatgptStreamFixture(); cleanups.push(() => fixture.close()); await fixture.ready();
    fixture.setResponse((_body, signal) => streamResponse([sseEvent(delta('x'.repeat(30_000))), sseEvent(completed)], signal));
    expect((await fixture.provider.streamResponse({ model: fixture.provider.state.models[0]!.slug, input: '합성' })).text).toHaveLength(30_000);
  });
  it('주석·여러 data 줄·알 수 없는 이벤트를 처리하고 완료한다', async () => {
    const fixture = await chatgptStreamFixture(); cleanups.push(() => fixture.close()); await fixture.ready();
    fixture.setResponse((_body, signal) => streamResponse([':keep-alive\n\n', sseEvent({ type: 'synthetic.heartbeat' }),
      'event: response.output_text.delta\ndata: {"type":"response.output_text.delta",\ndata: "delta":"합성 결과"}\n\n', sseEvent(completed)], signal));
    await expect(fixture.provider.streamResponse({ model: fixture.provider.state.models[0]!.slug, input: '합성' })).resolves.toEqual({ text: '합성 결과' });
  });
  it.each([2_000_000, 2_000_001])('전체 wire %i bytes의 포함/초과 경계를 검사한다', async bytes => {
    const fixture = await chatgptStreamFixture(); cleanups.push(() => fixture.close()); await fixture.ready();
    const tail = sseEvent(delta('ok')) + sseEvent(completed), chunks: string[] = [];
    let remaining = bytes - Buffer.byteLength(tail);
    while (remaining > 250_003) { chunks.push(':' + 'x'.repeat(250_000) + '\n\n'); remaining -= 250_003; }
    chunks.push(':' + 'x'.repeat(remaining - 3) + '\n\n', tail);
    expect(chunks.reduce((sum, chunk) => sum + Buffer.byteLength(chunk), 0)).toBe(bytes);
    fixture.setResponse((_body, signal) => streamResponse(chunks, signal));
    const request = fixture.provider.streamResponse({ model: fixture.provider.state.models[0]!.slug, input: '합성' });
    if (bytes === 2_000_000) await expect(request).resolves.toEqual({ text: 'ok' });
    else await expect(request).rejects.toMatchObject({ code: 'public.chatgptResponse' });
  });
  it('reader 오류를 안전하게 반환하고 다음 요청을 허용한다', async () => {
    const fixture = await chatgptStreamFixture(); cleanups.push(() => fixture.close()); await fixture.ready();
    fixture.setResponse((_body, signal) => streamResponse([sseEvent(delta('partial'))], signal, 'error'));
    const request = { model: fixture.provider.state.models[0]!.slug, input: '합성' };
    await expect(fixture.provider.streamResponse(request)).rejects.toMatchObject({ code: 'public.chatgptResponse' });
    expect(JSON.stringify(fixture.provider.state)).not.toContain('SYNTHETIC_PRIVATE');
    expect(fixture.responses.at(-1)!.body!.locked).toBe(false);
    fixture.setResponse((_body, signal) => good(signal)); await fixture.provider.refresh();
    await expect(fixture.provider.streamResponse(request)).resolves.toHaveProperty('text', '정상 합성 결과');
  });
  it.each(['provider', 'caller', 'deadline'] as const)('%s 취소는 부분 출력 뒤 기다리는 read를 중단하고 재요청한다', async method => {
    const fixture = await chatgptStreamFixture(); cleanups.push(() => fixture.close()); await fixture.ready();
    let reading!: () => void; const readingPromise = new Promise<void>(resolve => { reading = resolve; });
    fixture.setResponse((_body, signal) => streamResponse([sseEvent(delta('partial'))], signal, 'wait', reading));
    const cancellation = new AbortController(), deadline = new AbortController(), deltas: string[] = [];
    const timeout = method === 'deadline' ? vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal) : undefined;
    const request = { model: fixture.provider.state.models[0]!.slug, input: '합성', signal: cancellation.signal, onDelta: (text: string) => { deltas.push(text); } };
    const pending = fixture.provider.streamResponse(request), rejected = expect(pending).rejects.toMatchObject({ code: 'public.chatgptCancelled' });
    await readingPromise;
    expect(fixture.responses.at(-1)?.body?.locked).toBe(true);
    expect(deltas).toEqual(['partial']); expect(fixture.requests).toHaveLength(1);
    if (method === 'provider') fixture.provider.cancel();
    else if (method === 'caller') cancellation.abort();
    else { expect(timeout).toHaveBeenCalledWith(180_000); deadline.abort(new DOMException('Synthetic deadline', 'TimeoutError')); }
    await rejected; expect(fixture.responses.at(-1)!.body!.locked).toBe(false); expect(fixture.provider.state.status).toBe('ready');
    timeout?.mockRestore();
    fixture.setResponse((_body, signal) => good(signal));
    await expect(fixture.provider.streamResponse({ ...request, signal: undefined })).resolves.toHaveProperty('text', '정상 합성 결과');
  });
  it('미리 취소한 요청은 전송하지 않고 다음 요청을 허용한다', async () => {
    const fixture = await chatgptStreamFixture(); cleanups.push(() => fixture.close()); await fixture.ready();
    const controller = new AbortController(); controller.abort();
    await expect(fixture.provider.streamResponse({ model: fixture.provider.state.models[0]!.slug, input: '합성', signal: controller.signal })).rejects.toMatchObject({ code: 'public.chatgptCancelled' });
    expect(fixture.requests).toHaveLength(0); expect(fixture.provider.state.status).toBe('ready');
    fixture.setResponse((_body, signal) => good(signal));
    await expect(fixture.provider.streamResponse({ model: fixture.provider.state.models[0]!.slug, input: '합성' })).resolves.toHaveProperty('text', '정상 합성 결과');
  });
});

describe('실제 스트림 오류에서 학습 기록 보존', () => {
  const serviceFailures: typeof failures = [...failures.filter(([name]) => ['response.incomplete', 'response.refusal.done', 'malformed-json', 'output-limit', 'response-failed'].includes(name)),
    ['reader-error', () => [sseEvent(delta('partial'))]], ['cancel-pending-read', () => [sseEvent(delta('partial'))]]];
  it.each(serviceFailures)('%s가 기존 설명·답변·노트를 덮어쓰지 않는다', async (name, chunks) => {
    const fixture = await chatgptStreamFixture(); cleanups.push(() => fixture.close());
    const store = new LibraryStore(join(fixture.directory, 'library.json')), service = new AppService(store, undefined, undefined, fixture.provider);
    cleanups.push(() => service.dispose()); await service.initialize(); await fixture.provider.refresh();
    await service.addDocument({ title: '합성 스트림 회귀', source: '합성 원문은 복구 뒤에도 유지합니다.', goal: '' });
    const id = service.getState().library.activeDocumentId!;
    await service.study({ type: 'select-model', model: fixture.provider.state.models[0]!.slug });
    const successFactory = (body: Record<string, any>, signal?: AbortSignal) => streamResponse([sseEvent(delta(JSON.stringify(body.text?.format.schema.properties.verdict
      ? { reason: 'Synthetic comparison only', verdict: 'pass' }
      : { overview: '합성 설명입니다.', keyPoints: [{ title: '보존', explanation: '원문과 기록을 유지합니다.', quote: '합성 원문은 복구 뒤에도 유지합니다.' }], question: '무엇을 보존하나요?' }))), sseEvent(completed)], signal);
    fixture.setResponse(successFactory);
    await service.studySession({ type: 'start', documentId: id }); await service.explainStudy(id, 'brief');
    await service.studySession({ type: 'step', documentId: id, step: 'check' });
    await service.studySession({ type: 'answer', documentId: id, answer: '합성 저장 답변', unknown: false });
    await service.studySession({ type: 'step', documentId: id, step: 'note' }); await service.saveStudyNote(id);
    const before = service.getStudyWorkspace(id), library = store.exportLibrary();
    let reading!: () => void; const readingPromise = new Promise<void>(resolve => { reading = resolve; });
    const cancelling = name === 'cancel-pending-read', previousRequests = fixture.requests.length;
    fixture.setResponse((_body, signal) => streamResponse(chunks(), signal, cancelling ? 'wait' : name === 'reader-error' ? 'error' : 'close', reading));
    const pending = service.explainStudy(id, 'simple');
    const rejected = expect(pending.catch(error => { throw toPublicError(error); })).rejects.toMatchObject({ code: cancelling ? 'errors.requestCancelled' : 'public.chatgptResponse' });
    if (cancelling) { await readingPromise; expect(fixture.responses.at(-1)!.body!.locked).toBe(true); service.cancelRequest(); }
    await rejected;
    expect(fixture.requests.length).toBe(previousRequests + 1); expect(fixture.responses.at(-1)!.body!.locked).toBe(false);
    expect(service.getStudyWorkspace(id)).toEqual(before); expect(store.exportLibrary()).toEqual(library);
    expect(service.getState().busy).toBeNull();
    fixture.setResponse(successFactory); await service.refreshChatGPT();
    await expect(service.explainStudy(id, 'simple')).resolves.toHaveProperty('session.guideStyle', 'simple');
    expect(service.getStudyWorkspace(id).notes).toEqual(before.notes);
  });
});
