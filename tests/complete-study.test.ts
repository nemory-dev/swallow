import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { LibraryStore } from '../electron/library.js';
import { AppService } from '../electron/app-service.js';
import { createDocument } from '../src/learning/document.js';
import { applySessionAction, createStudySession, studyQuestion } from '../src/learning/session.js';
import { createBrowserPreview } from '../src/renderer/browser-preview.js';

const cleanups: (() => unknown | Promise<unknown>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); vi.unstubAllGlobals(); });
async function setup(source = '읽고 회상하면 학습 내용을 확인할 수 있습니다. '.repeat(60)) {
  const root = await mkdtemp(join(tmpdir(), 'swallow-complete-'));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  const store = new LibraryStore(join(root, 'library.json')); cleanups.push(() => store.close());
  await store.load();
  const doc = createDocument({ title: '보존할 원문', source, goal: '' }, { id: 'doc' });
  doc.translations = { 'unit-0': { en: { sourceText: doc.units[0]!.text, text: 'Read and recall.', targetLanguage: 'en', model: 'fixture', identity: { providerId: 'ollama', connectionId: 'local', upstreamModelId: 'fixture', responseLanguage: 'en' }, createdAt: doc.createdAt } } };
  await store.addDocument(doc);
  await store.updateStudySession(doc.id, (_, current, reference) => {
    const session = createStudySession(current, reference.sourceHash);
    return { ...session, step: 'check', answer: '기존 답변', terms: [{ kind: 'ai', term: '회상', explanation: '배운 내용을 떠올립니다.' }],
      relearning: [{ question: '어디가 어려웠나요?', answer: '이전 답변' }],
      answerFeedback: { question: studyQuestion(session), answer: '기존 답변', model: 'fixture', result: { assessment: '원문과 비교하세요.', missingPoints: ['원문 근거'], nextStep: '다시 확인하세요.' } } };
  });
  return { root, store, doc };
}

describe('답변과 노트 저장 후 다음 구간 이동', () => {
  it('확인 단계에서 피드백·용어·재학습을 노트에 보존하고 다음 구간으로 원자적으로 이동한다', async () => {
    const { store, root, doc } = await setup();
    const before = store.studyWorkspace(doc.id).session!, library = store.exportLibrary();
    await store.completeStudy(doc.id, before.answer, 'en');
    const saved = store.studyWorkspace(doc.id);
    expect(saved.session).toMatchObject({ step: 'explain', passageIndex: 1, answer: '', responseLanguage: 'en' });
    expect(saved.notes[0]).toMatchObject({ userAnswer: before.answer, answerFeedback: before.answerFeedback, terms: before.terms, relearning: before.relearning });
    expect(store.exportLibrary()).toEqual(library);
    store.close();
    const reopened = new LibraryStore(join(root, 'library.json')); cleanups.push(() => reopened.close()); await reopened.load();
    expect(reopened.studyWorkspace(doc.id)).toEqual(saved);
  });
  it('바뀐 답변은 저장하되 이전 답변의 피드백은 옮기지 않는다', async () => {
    const { store, doc } = await setup();
    await store.completeStudy(doc.id, '수정한 답변');
    expect(store.studyWorkspace(doc.id).notes[0]?.userAnswer).toBe('수정한 답변');
    expect(store.studyWorkspace(doc.id).notes[0]?.answerFeedback).toBeUndefined();
  });
  it('재학습 후 같은 답변을 제출하면 모름을 해제하고 재학습 이력을 보존한다', async () => {
    const { store, doc } = await setup();
    await store.updateStudySession(doc.id, (session, document) => applySessionAction(document, session!, { type: 'relearn', documentId: doc.id, answer: '기존 답변' }));
    await store.updateStudySession(doc.id, (session, document) => applySessionAction(document, session!, { type: 'step', documentId: doc.id, step: 'check' }));
    const before = store.studyWorkspace(doc.id).session!;
    expect(before.unknown).toBe(true);
    const completed = await store.completeStudy(doc.id, before.answer);
    expect(completed.notes[0]).toMatchObject({ userAnswer: before.answer, unknown: false, unresolved: [], relearning: before.relearning });
    expect(completed.session).toMatchObject({ step: 'explain', passageIndex: 1 });
  });
  it('재학습 후 빈 답변의 명시적 제출은 모름 노트로 저장하지 않고 기존 상태를 유지한다', async () => {
    const { store, doc } = await setup();
    await store.updateStudySession(doc.id, (session, document) => applySessionAction(document, session!, { type: 'relearn', documentId: doc.id, answer: '' }));
    await store.updateStudySession(doc.id, (session, document) => applySessionAction(document, session!, { type: 'step', documentId: doc.id, step: 'check' }));
    const before = store.studyWorkspace(doc.id);
    await expect(store.completeStudy(doc.id, '')).rejects.toThrow('답변');
    expect(store.studyWorkspace(doc.id)).toEqual(before);
  });
  it('마지막 구간은 완료로 남고 재저장해도 노트가 중복되지 않는다', async () => {
    const { store, doc } = await setup('마지막 원문입니다.');
    await store.completeStudy(doc.id, '기존 답변');
    const first = store.studyWorkspace(doc.id).notes[0]!;
    await store.completeStudy(doc.id, '기존 답변');
    expect(store.studyWorkspace(doc.id).session?.step).toBe('done');
    expect(store.studyWorkspace(doc.id).notes).toHaveLength(1);
    expect(store.studyWorkspace(doc.id).notes[0]?.createdAt).toBe(first.createdAt);
  });
  it('다음 위치 쓰기 실패 시 새 답변·노트 삽입을 함께 롤백하고 재시작해도 기존 기록을 유지한다', async () => {
    const { root, store, doc } = await setup();
    await store.completeStudy(doc.id, '기존 답변');
    await store.updateStudySession(doc.id, session => ({ ...session!, step: 'check', answer: '다음 원래 답변' }));
    const before = store.studyWorkspace(doc.id), library = store.exportLibrary();
    const db = new DatabaseSync(store.databasePath);
    db.exec("CREATE TRIGGER fail_complete BEFORE UPDATE ON study_sessions BEGIN SELECT RAISE(ABORT,'fixture'); END");
    await expect(store.completeStudy(doc.id, '저장되지 않아야 할 답변')).rejects.toThrow('이전 기록');
    expect(store.studyWorkspace(doc.id)).toEqual(before); expect(store.exportLibrary()).toEqual(library);
    db.close(); store.close();
    const reopened = new LibraryStore(join(root, 'library.json')); cleanups.push(() => reopened.close()); await reopened.load();
    expect(reopened.studyWorkspace(doc.id)).toEqual(before);
  });
  it('빈 답변과 설명 단계는 기존 상태를 변경하지 않는다', async () => {
    const { store, doc } = await setup(); const before = store.studyWorkspace(doc.id);
    await expect(store.completeStudy(doc.id, ' ')).rejects.toThrow(); expect(store.studyWorkspace(doc.id)).toEqual(before);
    await store.updateStudySession(doc.id, session => ({ ...session!, step: 'explain' }));
    await expect(store.completeStudy(doc.id, '답변')).rejects.toThrow();
  });
  it('서비스는 현재 학습 상태와 노트를 함께 반환한다', async () => {
    const { store, doc } = await setup(); const service = new AppService(store); await service.initialize();
    const saved = await service.completeStudy(doc.id, '서비스 답변');
    expect(saved.notes[0]?.userAnswer).toBe('서비스 답변'); expect(saved.session?.passageIndex).toBe(1);
  });
  it('브라우저도 하나의 저장으로 답변·노트·다음 위치를 보존하고 quota 실패를 롤백한다', async () => {
    const entries = new Map<string, string>();
    vi.stubGlobal('window', { speechSynthesis: undefined });
    const storage = { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => entries.set(key, value) };
    vi.stubGlobal('localStorage', storage);
    const bridge = createBrowserPreview();
    await bridge.addDocument({ title: '브라우저', source: '학습 원문을 보존합니다. '.repeat(80), goal: '' });
    const id = (await bridge.getState()).library.activeDocumentId!;
    await bridge.studySession({ type: 'start', documentId: id });
    await bridge.studySession({ type: 'step', documentId: id, step: 'check' });
    const before = entries.get('swallow.study.v1');
    vi.stubGlobal('localStorage', { ...storage, setItem: () => { throw new Error('quota'); } });
    await expect(bridge.completeStudy(id, '답변')).rejects.toThrow('저장'); expect(entries.get('swallow.study.v1')).toBe(before);
    vi.stubGlobal('localStorage', storage);
    const saved = await bridge.completeStudy(id, '답변');
    expect(saved.session?.passageIndex).toBe(1); expect(saved.notes[0]?.userAnswer).toBe('답변');
    expect(await createBrowserPreview().getStudyWorkspace(id)).toEqual(saved);
  });
});
