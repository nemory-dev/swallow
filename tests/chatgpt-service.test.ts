import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { AppService } from '../electron/app-service.js';
import { LibraryStore } from '../electron/library.js';
import { aiUnavailableReason } from '../src/shared/ai.js';
import { localProvider } from './helpers/local-provider.js';
import { qualityReply } from './helpers/quality-review.js';
import type { ChatGPTState } from '../src/shared/chatgpt.js';
import { pdfSource } from '../src/learning/pdf.js';
import type { CoachRequest } from '../src/shared/types.js';
const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => { for (const fn of cleanup.splice(0).reverse()) await fn(); });
async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), 'swallow-chatgpt-service-'));
  cleanup.push(() => rm(directory, { recursive: true, force: true }));
  const state: ChatGPTState = { status: 'ready', activeAccountId: 'fixture', accounts: [], firstUsePending: false,
    models: [{ slug: 'chatgpt:fixture:model', displayName: 'Fixture', providerId: 'chatgpt', connectionId: 'fixture', upstreamModelId: 'model' }] };
  const listeners = new Set<() => void>();
  const provider = {
    state, initialize: async () => {}, subscribe: (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); },
    signIn: async () => {}, refresh: async () => {}, cancelSignIn() {}, cancel() {}, dispose() {}, acknowledgeFirstUse: async () => {},
    disconnect: async () => { state.status = 'disconnected'; state.models = []; listeners.forEach(fn => fn()); },
    streamResponse: async (request: CoachRequest) => qualityReply(request) ?? { text: JSON.stringify({ overview: '읽은 내용을 회상합니다.', keyPoints: [{ title: '회상', explanation: '원문을 떠올립니다.', quote: '회상한다.' }], question: '무엇을 하나요?' }) },
  };
  const service = new AppService(new LibraryStore(join(directory, 'library.json')), localProvider('ollama:fixture'), undefined, provider);
  cleanup.push(() => service.dispose()); await service.initialize();
  await service.addDocument({ title: '회상', source: '회상한다.', goal: '' });
  const id = service.getState().library.activeDocumentId!;
  await service.study({ type: 'select-model', model: state.models[0]!.slug });
  return { service, provider, id };
}
describe('ChatGPT 선택과 학습 기록', () => {
  it('외부 검색을 허용한 구간 질문은 선택문과 질문만 보내고 명시적 저장까지 기록을 바꾸지 않는다', async () => {
    const { service, provider, id } = await fixture();
    const requests: CoachRequest[] = [];
    const text = '본문은 회상을 말합니다. 외부 연구도 함께 확인하세요. [1]';
    provider.streamResponse = async request => { requests.push(request); return { text, webSearch: { searched: true, citations: [{ start: text.indexOf('[1]'), end: text.length, title: '연구', url: 'https://example.com/' }] } }; };
    const before = service.getState().library.documents[0];
    const answer = await service.askSourceQuestion({ documentId: id, unitId: 'unit-0', start: 0, end: 5, quote: '회상한다.', question: '최근 연구는?', webSearch: true });
    expect(requests).toHaveLength(1); expect(requests[0]?.webSearch).toBe(true);
    const payload = JSON.parse((requests[0]?.input as { content: string }[])[1]!.content);
    expect(payload).toEqual({ source: '회상한다.', sourceQuestion: '최근 연구는?' });
    expect(answer.search?.searched).toBe(true);
    expect(service.getState().library.documents[0]).toEqual(before);
    await service.study({ type: 'save-question-note', documentId: id, note: answer });
    expect(service.getState().library.documents[0]?.questionNotes).toEqual([answer]);
  });
  it('그림은 그 질문에서 승인했을 때만 ChatGPT로 보내고 승인 여부는 기록에 남기지 않는다', async () => {
    const { service, provider } = await fixture();
    const requests: CoachRequest[] = []; let crops = 0;
    provider.streamResponse = async request => { requests.push(request); return qualityReply(request) ?? { text: JSON.stringify({ overview: '읽은 내용을 회상합니다.', keyPoints: [{ title: '회상', explanation: '원문을 떠올립니다.', quote: '회상한다.' }], question: '무엇을 하나요?' }) }; };
    const pdf = pdfSource([{ text: '회상한다.', method: 'text' }]);
    await service.addDocument({ title: 'PDF', source: pdf.source, goal: '', pdf: { assetId: 'a'.repeat(64), pages: pdf.pages } } as never);
    const doc = service.getState().library.documents.find(d => d.pdf)!, start = doc.source.indexOf('회상한다.');
    const input = { documentId: doc.id, unitId: doc.units[0]!.id, start, end: start + 5, quote: '회상한다.', question: '그림은?', imageOffset: start };
    const crop = async () => { crops++; return 'data:image/jpeg;base64,/9j/2Q=='; };
    await expect(service.askSourceQuestion(input, crop)).rejects.toMatchObject({ code: 'public.imageConsent' });
    expect({ crops, requests: requests.length }).toEqual({ crops: 0, requests: 0 });
    const answer = await service.askSourceQuestion({ ...input, imageConsent: true }, crop);
    expect(crops).toBe(1); expect(JSON.stringify(requests)).toContain('input_image');
    expect(answer.imageOffset).toBe(start); expect(answer).not.toHaveProperty('imageConsent');
    await expect(service.askSourceQuestion({ ...input, imageConsent: true }, async () => { throw new Error('원본 없음'); })).rejects.toThrow('원본 없음');
  });
  it('선택한 ChatGPT로 설명을 저장하고 제공자·계정 출처를 보존한다', async () => {
    const { service, id } = await fixture();
    expect(aiUnavailableReason(service.getState(), true)).toBeNull();
    await service.studySession({ type: 'start', documentId: id });
    const result = await service.explainStudy(id, 'brief');
    expect(result.session?.guide?.identity).toMatchObject({ providerId: 'chatgpt', connectionId: 'fixture', upstreamModelId: 'model' });
  });
  it('로그아웃 뒤 늦게 도착한 결과를 저장하지 않고 Ollama는 계속 사용할 수 있다', async () => {
    const { service, provider, id } = await fixture();
    let finish: ((value: { text: string }) => void) | undefined;
    provider.streamResponse = () => new Promise(resolve => { finish = resolve; });
    await service.studySession({ type: 'start', documentId: id });
    const request = service.explainStudy(id, 'brief'); const rejected = expect(request).rejects.toThrow();
    while (!finish) await new Promise(resolve => setTimeout(resolve, 1));
    await service.disconnectChatGPT(); finish({ text: '{}' }); await rejected;
    expect(service.getStudyWorkspace(id).session?.guide).toBeUndefined();
    expect(service.getState().library.selectedModel).toBe('chatgpt:fixture:model');
    await service.study({ type: 'select-model', model: 'ollama:fixture' });
    expect(aiUnavailableReason(service.getState(), true)).toBeNull();
  });
});
