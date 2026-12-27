import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { AppService } from '../electron/app-service.js';
import { LibraryStore } from '../electron/library.js';
import { applyStudyAction, createDocument, emptyLibrary, validateLibrary } from '../src/learning/document.js';
import { createStudySession } from '../src/learning/session.js';
import { pdfSource } from '../src/learning/pdf.js';
import { DatabaseSync } from 'node:sqlite';
import { localProvider } from './helpers/local-provider.js';
import { qualityReply } from './helpers/quality-review.js';
import type { CoachInputMessage, CoachRequest, SourceQuestionInput, SourceQuestionNote } from '../src/shared/types.js';
import { PublicError } from '../src/shared/public-errors.js';
import { validateSourceQuestionInput, validateSourceQuestionNote } from '../src/learning/source-question.js';

const cleanups: (() => unknown | Promise<unknown>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); });
const source = '비공개 앞부분\n선택한 원문은 근거를 정확하게 보존합니다.\n비공개 뒷부분';
function selection(documentId: string): SourceQuestionInput {
  const quote = '선택한 원문은 근거를 정확하게 보존합니다.', start = source.indexOf(quote);
  return { documentId, unitId: 'unit-0', start, end: start + quote.length, quote, question: '근거 보존은 무엇인가요?' };
}
function note(documentId: string, id = 'note-1'): SourceQuestionNote {
  return { ...selection(documentId), id, answer: '선택한 원문을 그대로 보존한다는 뜻입니다.', model: 'test', identity: { providerId: 'ollama', connectionId: 'fixture', upstreamModelId: 'test', responseLanguage: 'ko' }, createdAt: '2026-11-29T00:00:00.000Z' };
}
async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'swallow-question-')); cleanups.push(() => rm(root, { recursive: true, force: true }));
  const store = new LibraryStore(join(root, 'library.json')), client = localProvider();
  const requests: CoachRequest[] = [];
  client.streamResponse = async request => {
    requests.push(request); const quality = qualityReply(request); if (quality) return quality;
    const payload = JSON.parse((request.input as CoachInputMessage[])[1]!.content as string);
    return { text: JSON.stringify({ overview: '원문에 있는 근거를 그대로 유지한다는 뜻입니다.', keyPoints: [{ title: '원문 보존', explanation: '선택한 내용이 바뀌지 않게 보존합니다.', quote: payload.source }], question: '추가로 시험하지 않습니다.' }) };
  };
  const service = new AppService(store, client); cleanups.push(() => service.dispose());
  await service.initialize(['ko-KR']); await service.study({ type: 'select-model', model: 'test' });
  await service.addDocument({ title: '비공개 제목', source, goal: '비공개 학습 목표' });
  const id = service.getState().library.activeDocumentId!;
  return { root, store, client, service, requests, id };
}

describe('원문에 연결한 질문 노트 형식', () => {
  it('검색 선택과 검증된 인용을 보존하며 과거 노트 형식도 그대로 읽는다', () => {
    const doc = createDocument({ title: '자료', source, goal: '' }, { id: 'doc' });
    expect(validateSourceQuestionInput({ ...selection(doc.id), webSearch: true }, doc).webSearch).toBe(true);
    expect(() => validateSourceQuestionInput({ ...selection(doc.id), webSearch: 'true' }, doc)).toThrow();
    const saved = { ...note(doc.id), webSearch: true, search: { searched: true, citations: [{ start: 0, end: 2, title: '공식 근거', url: 'https://example.com/' }] } };
    expect(validateSourceQuestionNote(saved, doc)).toEqual(saved);
    expect(validateSourceQuestionNote(note(doc.id), doc)).toEqual(note(doc.id));
    expect(() => validateSourceQuestionNote({ ...saved, search: { searched: true, citations: [] } }, doc)).toThrow();
    expect(() => validateSourceQuestionNote({ ...saved, search: { searched: true, citations: [{ ...saved.search.citations[0], url: 'file:///private/data' }] } }, doc)).toThrow();
  });
  it('선택 질문 노트는 명시적 저장 때만 추가하고 원문·읽기 단위·번역은 그대로 둔다', () => {
    const doc = createDocument({ title: '자료', source, goal: '' }, { id: 'doc' });
    const initial = { ...emptyLibrary(), documents: [doc], activeDocumentId: doc.id };
    const saved = applyStudyAction(initial, { type: 'save-question-note', documentId: doc.id, note: note(doc.id) });
    expect(saved.documents[0]?.questionNotes).toEqual([note(doc.id)]);
    expect({ ...saved.documents[0], questionNotes: undefined }).toEqual({ ...doc, questionNotes: undefined });
    expect(initial.documents[0]?.questionNotes).toBeUndefined();
    expect(applyStudyAction(saved, { type: 'save-question-note', documentId: doc.id, note: note(doc.id) })).toEqual(saved);
    expect(validateLibrary(saved)).toEqual(saved);
    expect(applyStudyAction(saved, { type: 'delete-question-note', documentId: doc.id, noteId: 'note-1' }).documents[0]?.questionNotes).toEqual([]);
  });
  it.each([
    { start: -1 }, { end: 9999 }, { unitId: 'wrong' }, { quote: '위조한 원문' }, { documentId: 'other' },
    { question: '' }, { question: '질'.repeat(1501) }, { answer: '답'.repeat(12001) }, { createdAt: 'invalid' },
  ])('잘못된 위치나 길이는 가져오기와 저장에서 거절한다: case %#', changed => {
    const doc = createDocument({ title: '자료', source, goal: '' }, { id: 'doc' });
    const invalid = { ...note(doc.id), ...changed };
    expect(() => validateLibrary({ ...emptyLibrary(), documents: [{ ...doc, questionNotes: [invalid] }], activeDocumentId: doc.id })).toThrow();
    expect(() => applyStudyAction({ ...emptyLibrary(), documents: [doc], activeDocumentId: doc.id }, { type: 'save-question-note', documentId: doc.id, note: invalid })).toThrow();
  });
  it('시작 읽기 단위에 연결된 긴 선택은 다음 단위를 걸칠 수 있지만 잘못된 anchor와 6,000자 초과는 거절한다', () => {
    const text = '가'.repeat(7000), doc = createDocument({ title: '긴 도식', source: text, goal: '' }, { id: 'doc' });
    const valid = { ...note(doc.id), start: 1700, end: 2500, quote: text.slice(1700, 2500) };
    const library = { ...emptyLibrary(), documents: [doc], activeDocumentId: doc.id };
    expect(applyStudyAction(library, { type: 'save-question-note', documentId: doc.id, note: valid }).documents[0]?.questionNotes).toEqual([valid]);
    expect(() => applyStudyAction(library, { type: 'save-question-note', documentId: doc.id, note: { ...valid, unitId: 'unit-1' } })).toThrow();
    expect(() => applyStudyAction(library, { type: 'save-question-note', documentId: doc.id, note: { ...valid, start: 0, end: 6001, quote: text.slice(0, 6001) } })).toThrow();
  });
  it('기존 노트 ID의 다른 값과 200개 제한을 거절하고 같은 노트 재저장은 허용한다', () => {
    const doc = createDocument({ title: '자료', source, goal: '' }, { id: 'doc' });
    doc.questionNotes = Array.from({ length: 200 }, (_, index) => note(doc.id, `note-${index}`));
    const library = { ...emptyLibrary(), documents: [doc], activeDocumentId: doc.id };
    expect(() => applyStudyAction(library, { type: 'save-question-note', documentId: doc.id, note: note(doc.id, 'extra') })).toThrow();
    expect(() => applyStudyAction(library, { type: 'save-question-note', documentId: doc.id, note: { ...note(doc.id), answer: '다른 답' } })).toThrow();
    expect(applyStudyAction(library, { type: 'save-question-note', documentId: doc.id, note: note(doc.id) })).toEqual(library);
  });
});

describe('선택한 원문 질문 서비스', () => {
  it('Ollama에서 검색을 요청해도 원격 제공자로 자동 전환하거나 검색한 척하지 않는다', async () => {
    const { service, requests, id } = await setup();
    await expect(service.askSourceQuestion({ ...selection(id), webSearch: true })).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });
  it('선택 질문의 진행 상태를 설명 생성과 구분하고 중복 요청을 거절한다', async () => {
    const { service, client, id, store } = await setup();
    const before = store.exportLibrary();
    client.streamResponse = async () => new Promise(() => {});
    const pending = service.askSourceQuestion(selection(id)), rejected = expect(pending).rejects.toThrow('취소');
    try {
      expect(service.getState().busy?.kind).toBe('question');
      await expect(service.askSourceQuestion(selection(id))).rejects.toThrow();
    } finally { service.cancelRequest(); await rejected; }
    expect(service.getState().notice).toBeNull();
    expect(store.exportLibrary()).toEqual(before);
  });
  it('질문 실패는 호출한 패널에 전달하고 전역 오류 알림을 중복 생성하지 않는다', async () => {
    const { service, client, id, store } = await setup();
    const before = store.exportLibrary();
    client.streamResponse = async () => { throw new Error('fixture question failure'); };
    await expect(service.askSourceQuestion(selection(id))).rejects.toThrow();
    expect(service.getState().notice).toBeNull();
    expect(service.getState().busy).toBeNull();
    expect(store.exportLibrary()).toEqual(before);
  });
  it('학습 시작 없이 선택 원문과 질문만 전송하고 임시 답변을 자동 저장하지 않는다', async () => {
    const { service, store, requests, id } = await setup();
    const before = store.exportLibrary();
    const result = await service.askSourceQuestion(selection(id));
    expect(result).toMatchObject({ ...selection(id), model: 'test', identity: { providerId: 'ollama', connectionId: 'fixture', responseLanguage: 'ko' } });
    expect(result.answer).toContain('원문에 있는 근거'); expect(result.answer).not.toContain('추가로 시험');
    expect(requests).toHaveLength(2);
    expect(JSON.parse((requests[0]!.input as CoachInputMessage[])[1]!.content as string)).toEqual({ source: selection(id).quote, sourceQuestion: selection(id).question });
    expect(JSON.stringify(requests)).not.toMatch(/비공개 앞부분|비공개 뒷부분|비공개 제목|비공개 학습 목표/);
    expect(store.exportLibrary()).toEqual(before); expect(service.getStudyWorkspace(id)).toEqual({ session: null, notes: [] });
    expect(service.getState().busy).toBeNull();
  });
  it('잘못된 원문 범위는 AI에 전달하지 않는다', async () => {
    const { service, id, requests } = await setup();
    await expect(service.askSourceQuestion({ ...selection(id), end: source.length + 1 })).rejects.toThrow();
    await expect(service.askSourceQuestion({ ...selection(id), quote: '외부로 보낼 잘못된 내용' })).rejects.toThrow();
    expect(requests).toEqual([]);
  });
  it('명시적 저장과 재열기는 기존 학습 노트·답변·번역·구간 규칙을 유지한다', async () => {
    const { root, store, service, id, requests } = await setup();
    await store.update(state => {
      const doc = state.documents[0]!;
      doc.translations = { 'unit-0': { ko: { sourceText: source, text: '보존할 번역', targetLanguage: 'ko', model: 'test', identity: note(id).identity, createdAt: doc.createdAt } } };
      return state;
    });
    await store.updateStudySession(id, (_, doc, reference) => ({ ...createStudySession(doc, reference.sourceHash), step: 'note', answer: '보존할 학습 답변' }));
    await store.saveStudyNote(id); const workspace = store.studyWorkspace(id), before = store.exportLibrary().documents[0]!;
    // Refresh service state after fixture writes through the existing select path.
    await service.study({ type: 'select-document', documentId: id });
    const answer = await service.askSourceQuestion(selection(id));
    expect(JSON.stringify(answer)).not.toContain('보존할 학습 답변');
    expect(JSON.stringify(requests)).not.toContain('보존할 학습 답변');
    await service.study({ type: 'save-question-note', documentId: id, note: answer });
    await service.study({ type: 'save-question-note', documentId: id, note: answer });
    store.close(); const reopened = new LibraryStore(join(root, 'library.json')); cleanups.push(() => reopened.close()); await reopened.load();
    const saved = reopened.exportLibrary().documents[0]!;
    expect(saved.questionNotes).toEqual([answer]); expect({ ...saved, questionNotes: undefined }).toEqual({ ...before, questionNotes: undefined });
    expect(reopened.studyWorkspace(id)).toEqual(workspace);
  });
  it('선택한 PDF 텍스트만 전송하고 전체 페이지 이미지·페이지 메모는 포함하지 않는다', async () => {
    const { service, store, requests } = await setup();
    const pdf = pdfSource([{ text: source, method: 'text' }]);
    pdf.pages[0]!.note = '전송하지 않을 페이지 메모';
    const document = createDocument({ title: 'PDF 제목', source: pdf.source, goal: '', pdf: { assetId: 'a'.repeat(64), pages: pdf.pages } }, { id: 'pdf' });
    await store.addDocument(document); await service.study({ type: 'select-document', documentId: document.id });
    const quote = selection('pdf').quote, start = document.source.indexOf(quote);
    const result = await service.askSourceQuestion({ ...selection('pdf'), start, end: start + quote.length });
    expect(result.quote).toBe(quote);
    expect(JSON.stringify(requests)).not.toMatch(/input_image|페이지 메모|PDF 제목|비공개 앞부분|비공개 뒷부분/);
  });
  it('로컬 모델에는 그림을 승인 없이 함께 보내고 이미지를 못 읽으면 글만으로 답한다', async () => {
    const { service, store, client, requests } = await setup();
    const pdf = pdfSource([{ text: source, method: 'text' }]);
    const document = createDocument({ title: 'PDF', source: pdf.source, goal: '', pdf: { assetId: 'a'.repeat(64), pages: pdf.pages } }, { id: 'pdf' });
    await store.addDocument(document); await service.study({ type: 'select-document', documentId: document.id });
    const quote = selection('pdf').quote, start = document.source.indexOf(quote);
    const input = { ...selection('pdf'), start, end: start + quote.length, imageOffset: start }, crop = async () => 'data:image/jpeg;base64,/9j/2Q==';
    const original = client.streamResponse;
    client.streamResponse = async request => {
      const content = (request.input as CoachInputMessage[])[1]!.content;
      if (typeof content === 'string') return original(request);
      return original({ ...request, input: (request.input as CoachInputMessage[]).map(m => typeof m.content === 'string' ? m : { ...m, content: (m.content[0] as { text: string }).text }) as CoachInputMessage[] });
    };
    expect((await service.askSourceQuestion(input, crop)).imageOffset).toBe(start);
    client.streamResponse = async request => {
      if (JSON.stringify(request.input).includes('input_image')) throw new PublicError('public.localVision');
      return original(request);
    };
    requests.length = 0;
    const textOnly = await service.askSourceQuestion(input, crop);
    expect(textOnly.answer).toBeTruthy(); expect(textOnly.imageOffset).toBeUndefined(); expect(requests.length).toBeGreaterThan(0);
    expect((await service.askSourceQuestion(input, async () => { throw new Error('원본 없음'); })).imageOffset).toBeUndefined();
  });
  it('질문 노트 저장 실패는 이전 노트와 원문을 유지하고 같은 답변으로 재시도할 수 있다', async () => {
    const { store, service, id } = await setup();
    const answer = await service.askSourceQuestion(selection(id)), before = store.exportLibrary();
    const db = new DatabaseSync(store.databasePath);
    db.exec("CREATE TRIGGER fail_question BEFORE UPDATE ON documents BEGIN SELECT RAISE(ABORT,'fixture'); END");
    await expect(service.study({ type: 'save-question-note', documentId: id, note: answer })).rejects.toThrow('이전 기록');
    expect(store.exportLibrary()).toEqual(before);
    db.exec('DROP TRIGGER fail_question'); db.close();
    await service.study({ type: 'save-question-note', documentId: id, note: answer });
    expect(store.exportLibrary().documents[0]?.questionNotes).toEqual([answer]);
  });
  it('질문 노트 메타데이터 저장은 진행 중인 다른 학습 설명을 취소하지 않는다', async () => {
    const { service, client, id } = await setup(); await service.studySession({ type: 'start', documentId: id });
    const respond = client.streamResponse; let finish: (() => void) | undefined;
    client.streamResponse = async request => {
      if (!qualityReply(request)) await new Promise<void>(resolve => { finish = resolve; });
      return respond(request);
    };
    const pending = service.explainStudy(id, 'brief');
    while (!finish) await new Promise(resolve => setTimeout(resolve, 1));
    await service.study({ type: 'save-question-note', documentId: id, note: note(id) });
    finish();
    await expect(pending).resolves.toHaveProperty('session.guide');
    expect(service.getState().library.documents[0]?.questionNotes).toEqual([note(id)]);
  });
  it('품질 대조 중 취소하면 늦게 통과한 답변도 반환하거나 저장하지 않는다', async () => {
    const { service, client, id, store } = await setup();
    const respond = client.streamResponse; let finish: ((value: { text: string }) => void) | undefined;
    client.streamResponse = async request => qualityReply(request) ? new Promise(resolve => { finish = resolve; }) : respond(request);
    const pending = service.askSourceQuestion(selection(id)), rejected = expect(pending).rejects.toThrow('취소');
    while (!finish) await new Promise(resolve => setTimeout(resolve, 1));
    service.cancelRequest(); await rejected;
    finish({ text: JSON.stringify({ reason: 'late', verdict: 'pass' }) }); await Promise.resolve();
    expect(store.exportLibrary().documents[0]?.questionNotes).toBeUndefined();
  });
  it.each(['cancel', 'document', 'model', 'connection'] as const)('%s 변경 이후 늦은 AI 답변은 반환하거나 저장하지 않는다', async change => {
    const { service, client, id, store } = await setup();
    let finish: ((value: { text: string }) => void) | undefined;
    client.streamResponse = async () => new Promise(resolve => { finish = resolve; });
    const pending = service.askSourceQuestion(selection(id)), rejected = expect(pending).rejects.toThrow();
    while (!finish) await new Promise(resolve => setTimeout(resolve, 1));
    if (change === 'cancel') service.cancelRequest();
    if (change === 'document') await service.addDocument({ title: '다른 자료', source: '새 원문', goal: '' });
    if (change === 'model') await service.study({ type: 'select-model', model: 'test' });
    if (change === 'connection') await service.disconnectOllama();
    await rejected;
    finish({ text: JSON.stringify({ overview: '늦은 답변', keyPoints: [{ title: '근거', explanation: '늦은 설명', quote: selection(id).quote }], question: '늦은 질문' }) });
    await Promise.resolve();
    expect(store.exportLibrary().documents.find(doc => doc.id === id)?.questionNotes).toBeUndefined(); expect(service.getState().busy).toBeNull();
  });
  it('품질 검사 거절 후 임시 답변은 반환하지 않고 다시 요청할 수 있다', async () => {
    const { service, client, id, store } = await setup(); const respond = client.streamResponse;
    client.streamResponse = async request => qualityReply(request) ? { text: JSON.stringify({ reason: '불확실', verdict: 'uncertain' }) } : respond(request);
    await expect(service.askSourceQuestion(selection(id))).rejects.toThrow('저장하지');
    expect(store.exportLibrary().documents[0]?.questionNotes).toBeUndefined();
    client.streamResponse = respond; await expect(service.askSourceQuestion(selection(id))).resolves.toHaveProperty('answer');
  });
});
