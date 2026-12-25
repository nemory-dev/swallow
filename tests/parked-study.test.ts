import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { LibraryStore } from '../electron/library.js';
import { applyStudyAction, createDocument } from '../src/learning/document.js';
import { pdfSource } from '../src/learning/pdf.js';
import { applySessionAction, createStudyNote, createStudySession, prepareStudyCompletion, studyQuestion, unfinishedStudies, validateStudySession } from '../src/learning/session.js';
import { createBrowserPreview } from '../src/renderer/browser-preview.js';
import type { SessionAction, StudyDocument, StudySession } from '../src/shared/types.js';

const hash = 'a'.repeat(64), now = '2026-12-25T00:00:00.000Z', later = '2026-12-25T01:00:00.000Z';
const document = (id = 'doc') => createDocument({ title: '이어 읽기', source: '한글 회상과 원문을 보존합니다.\n'.repeat(150), goal: '' }, { id, now });
const next = (answer?: string): SessionAction => ({ type: 'next', documentId: 'doc', ...(answer === undefined ? {} : { answer }) });
const previous = (answer = ''): SessionAction => ({ type: 'previous', documentId: 'doc', answer });
const step = (value: 'explain' | 'check' | 'note'): SessionAction => ({ type: 'step', documentId: 'doc', step: value });
const resume = (session: StudySession, answer = ''): SessionAction =>
  ({ type: 'resume', documentId: 'doc', unitId: session.unitId, passageIndex: session.passageIndex, answer });
const act = (doc: StudyDocument, session: StudySession, ...actions: SessionAction[]) =>
  actions.reduce((current, action) => applySessionAction(doc, current, action, later), session);

/** A preview with AI output, feedback and a looked-up term: everything a learner could lose by moving on. */
function preview(doc: StudyDocument, sourceHash = hash): StudySession {
  const visual = doc.pdf ? { visualEvidence: [{ page: 1, description: '그림', uncertainty: '확인 필요' }] } : {};
  const session: StudySession = {
    ...createStudySession(doc, sourceHash, now), step: 'note', answer: '쓰던 답변',
    guide: { overview: '설명', keyPoints: [{ title: '원문', explanation: '풀이', quote: '원문' }], question: '무엇을 보존하나요?', ...visual },
    guideModel: 'fixture', guideStyle: 'brief', terms: [{ term: '회상', explanation: '떠올리기', kind: 'ai' }],
  };
  session.answerFeedback = { question: studyQuestion(session), answer: '쓰던 답변', model: 'fixture', result: { assessment: '평가', missingPoints: [], nextStep: '다음', ...visual } };
  return validateStudySession(session, doc, sourceHash);
}

afterEach(() => vi.unstubAllGlobals());

describe('미완성 구간을 두고 이어 읽기', () => {
  it('쓰던 답변을 넘기면 노트 없이 이동하고 목록에서 같은 단계로 돌아온다', () => {
    const doc = document(), start = createStudySession(doc, hash, now);
    const moved = act(doc, start, step('check'), next('쓰다 만 답변'));
    expect(moved).toMatchObject({ passageIndex: 1, step: 'explain', answer: '' });
    expect(unfinishedStudies(doc, { session: moved, notes: [] })).toMatchObject([{ passageIndex: 0, step: 'check', answer: '쓰다 만 답변' }]);
    const back = act(doc, moved, resume(start));
    expect(back).toMatchObject({ passageIndex: 0, step: 'check', answer: '쓰다 만 답변' });
    expect(back.parked).toBeUndefined();
  });
  it('노트 미리보기의 설명·피드백·용어를 그대로 되돌린다', () => {
    const doc = document(), note = preview(doc);
    const back = act(doc, note, next(note.answer), next(), resume(note));
    expect(back).toEqual({ ...note, updatedAt: later });
  });
  it('읽어서 다시 도착하면 원문을 먼저 열고 쓰던 단계로 이어 간다', () => {
    const doc = document(), note = preview(doc);
    const arrived = act(doc, note, next(note.answer), previous());
    expect(arrived).toMatchObject({ passageIndex: 0, step: 'explain', resumeStep: 'note', answerFeedback: note.answerFeedback });
    expect(act(doc, arrived, step('note'))).toEqual({ ...note, updatedAt: later });
    expect(unfinishedStudies(doc, { session: act(doc, arrived, next('쓰던 답변')), notes: [] })).toMatchObject([{ step: 'note' }]);
  });
  it('읽기로 돌아간 뒤 이동해도 초안을 보관한다', () => {
    const doc = document(), start = createStudySession(doc, hash, now);
    const moved = act(doc, start, step('check'), step('explain'), next('읽기로 돌아가기 전 초안'));
    expect(moved.parked).toMatchObject([{ step: 'check', answer: '읽기로 돌아가기 전 초안' }]);
  });
  it('여러 구간의 초안을 서로 섞지 않고 문서 순서로 보여 준다', () => {
    const doc = document(), start = createStudySession(doc, hash, now);
    const second = act(doc, start, step('check'), next('첫째'));
    const third = act(doc, second, step('check'), next('둘째'));
    const first = act(doc, third, step('check'), resume(start, '셋째'));
    expect(first.answer).toBe('첫째');
    expect(unfinishedStudies(doc, { session: first, notes: [] }).map(item => [item.passageIndex, item.answer])).toEqual([[1, '둘째'], [2, '셋째']]);
  });
  it('답변을 고쳤으면 오래된 피드백을 함께 보관하지 않는다', () => {
    const doc = document(), note = preview(doc);
    const moved = act(doc, note, step('check'), next('고친 답변'));
    expect(moved.parked).toMatchObject([{ step: 'check', answer: '고친 답변', unknown: false }]);
    expect(moved.parked![0]!.answerFeedback).toBeUndefined();
    expect(moved.parked![0]!.guide).toEqual(note.guide);
  });
  it('초안을 넘기지 않은 이동은 기존처럼 막고 빈 답변은 보관하지 않는다', () => {
    const doc = document(), check = act(doc, createStudySession(doc, hash, now), step('check'));
    expect(() => act(doc, check, next())).toThrow();
    expect(act(doc, check, next('  ')).parked).toBeUndefined();
    expect(act(doc, createStudySession(doc, hash, now), next('이전에 저장한 답변')).parked).toBeUndefined();
  });
  it('재학습 기록을 이동 뒤에도 보존한다', () => {
    const doc = document(), start = createStudySession(doc, hash, now);
    const retry = act(doc, start, step('check'), { type: 'relearn', documentId: 'doc', answer: '모르는 부분' });
    expect(act(doc, retry, next('모르는 부분'), resume(start))).toMatchObject({ step: 'check', unknown: true, relearning: retry.relearning });
  });
  it('노트를 저장해도 다른 구간의 보관 상태를 유지하고 노트에는 섞지 않는다', () => {
    const doc = document(), note = preview(doc);
    const check = act(doc, note, next(note.answer), step('check'));
    const completed = prepareStudyCompletion(doc, check, '둘째 답변', later);
    expect(completed.session.parked).toEqual(check.parked);
    expect(JSON.stringify(completed.note)).not.toContain('쓰던 답변');
  });
  it('이미 저장한 노트와 같은 답변은 작성 중으로 표시하지 않는다', () => {
    const doc = document(), note = preview(doc), saved = createStudyNote(doc, note, now);
    const moved = act(doc, note, next(note.answer));
    expect(unfinishedStudies(doc, { session: moved, notes: [saved] })).toEqual([]);
    expect(unfinishedStudies(doc, { session: moved, notes: [{ ...saved, answerFeedback: undefined }] })).toHaveLength(1);
    const reread = act(doc, createStudySession(doc, hash, now), step('check'), next(saved.userAnswer));
    expect(unfinishedStudies(doc, { session: reread, notes: [saved] })).toEqual([]);
    expect(unfinishedStudies(doc, { session: moved, notes: [{ ...saved, userAnswer: '예전 답변' }] })).toHaveLength(1);
  });
  it('없는 구간 복귀와 변조된 보관 상태를 거절한다', () => {
    const doc = document(), start = createStudySession(doc, hash, now), moved = act(doc, start, step('check'), next('초안'));
    expect(() => act(doc, moved, { type: 'resume', documentId: 'doc', unitId: start.unitId, passageIndex: 2, answer: '' })).toThrow();
    const parked = moved.parked![0]!;
    for (const value of [{}, [{ ...parked, sourceHash: 'b'.repeat(64) }], [{ ...parked, documentId: 'other' }], [{ ...parked, step: 'done' }], [{ ...parked, passageIndex: 9999 }]]) {
      expect(() => validateStudySession({ ...moved, parked: value }, doc, hash)).toThrow();
    }
    expect(() => validateStudySession({ ...moved, resumeStep: 'done' }, doc, hash)).toThrow();
  });
});

describe('미완성 구간의 SQLite 보존', () => {
  const roots: string[] = [], stores: LibraryStore[] = [];
  afterEach(async () => { for (const store of stores.splice(0)) store.close(); for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true }); });
  async function open(root: string) { const store = new LibraryStore(join(root, 'library.json')); stores.push(store); await store.load(); return store; }
  async function setup(doc = document()) {
    const root = await mkdtemp(join(tmpdir(), 'swallow-parked-')); roots.push(root);
    const store = await open(root);
    await store.update(state => ({ ...state, documents: [doc], activeDocumentId: doc.id }));
    await store.updateStudySession('doc', (_, saved, ref) => preview(saved, ref.sourceHash));
    const send = (action: SessionAction) => store.updateStudySession('doc', (session, saved) => applySessionAction(saved, session!, action));
    return { root, store, send };
  }
  it('재시작 후에도 DB v4에서 미리보기를 되돌리고 다른 노트와 일정을 유지한다', async () => {
    const { root, store, send } = await setup();
    const before = store.studyWorkspace('doc').session!;
    await send(next(before.answer)); await send(step('check'));
    const saved = await store.completeStudy('doc', '둘째 구간 노트');
    await store.scheduleNoteReview(saved.notes[0]!.id, 'hard');
    const due = store.due('2099-01-01');
    store.close();
    const reopened = await open(root), workspace = reopened.studyWorkspace('doc');
    expect(workspace.session).toMatchObject({ passageIndex: 2, step: 'explain' });
    expect(unfinishedStudies(document(), workspace)).toHaveLength(1);
    const back = await reopened.updateStudySession('doc', (session, doc) => applySessionAction(doc, session!, resume(before)));
    expect({ ...back, updatedAt: before.updatedAt }).toEqual(before);
    expect(reopened.studyWorkspace('doc').notes).toEqual(saved.notes);
    expect(reopened.due('2099-01-01')).toEqual(due);
    const db = new DatabaseSync(join(root, 'library.sqlite'), { readOnly: true });
    expect(db.prepare('PRAGMA user_version').get()!.user_version).toBe(4);
    db.close();
  });
  it('저장에 실패하면 이동하지 않고 쓰던 상태를 유지한다', async () => {
    const { root, store, send } = await setup(), before = store.studyWorkspace('doc');
    const db = new DatabaseSync(join(root, 'library.sqlite'));
    db.exec("CREATE TRIGGER reject_session BEFORE UPDATE ON study_sessions BEGIN SELECT RAISE(ABORT,'disk full'); END;");
    await expect(send(next(before.session!.answer))).rejects.toThrow('저장하지 못했습니다');
    expect(store.studyWorkspace('doc')).toEqual(before);
    db.exec('DROP TRIGGER reject_session'); db.close();
    expect((await send(next(before.session!.answer))).parked).toHaveLength(1);
  });
  it('현재 구간의 노트를 저장했어도 미완성 구간이 있으면 자동 보관하지 않는다', async () => {
    const { store, send } = await setup();
    await send(next('쓰던 답변')); await send(step('check'));
    await send({ type: 'answer', documentId: 'doc', answer: '둘째', unknown: false }); await send(step('note'));
    await store.saveStudyNote('doc');
    expect(store.studyWorkspace('doc').session).toMatchObject({ step: 'done', parked: [{ step: 'note' }] });
    await store.update(state => ({ ...state, documents: [...state.documents, document('other')], activeDocumentId: 'other' }));
    await store.setAutoArchive(true);
    expect(await store.maintain('2028-01-01T00:00:00.000Z')).toBe(0);
  });
  it('PDF 메모가 바뀐 쪽의 보관 피드백만 무효화하고 답변은 남긴다', async () => {
    const pdf = pdfSource([{ text: '한글 원문 하나입니다.', method: 'text' }, { text: '한글 원문 둘입니다.', method: 'text' }]);
    const { store, send } = await setup(createDocument({ title: 'PDF', source: pdf.source, goal: '', pdf: { assetId: 'c'.repeat(64), pages: pdf.pages } }, { id: 'doc', now }));
    await send(next('쓰던 답변'));
    const memo = (page: number) => store.update(state => applyStudyAction(state, { type: 'save-pdf-note', documentId: 'doc', page, note: '새 메모' }));
    await memo(2);
    expect(store.studyWorkspace('doc').session!.parked![0]!.answerFeedback).toBeDefined();
    await memo(1);
    const parked = store.studyWorkspace('doc').session!.parked![0]!;
    expect(parked).toMatchObject({ step: 'note', answer: '쓰던 답변', terms: [{ term: '회상' }] });
    expect(parked.guide).toBeUndefined(); expect(parked.answerFeedback).toBeUndefined();
  });
});

describe('미완성 구간의 브라우저 보존', () => {
  it('새 bridge에서도 이어 쓰고, 저장 공간이 부족하면 이동하지 않는다', async () => {
    const entries = new Map<string, string>();
    const storage = { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => { entries.set(key, value); }, removeItem: (key: string) => { entries.delete(key); } };
    vi.stubGlobal('window', { speechSynthesis: undefined }); vi.stubGlobal('localStorage', storage);
    const bridge = createBrowserPreview();
    await bridge.addDocument({ title: '자료', source: '검색으로 근거를 찾는다. '.repeat(70), goal: '' });
    const id = (await bridge.getState()).library.activeDocumentId!;
    const start = (await bridge.studySession({ type: 'start', documentId: id })).session!;
    await bridge.studySession({ type: 'step', documentId: id, step: 'check' });
    vi.stubGlobal('localStorage', { ...storage, setItem: () => { throw new Error('quota'); } });
    await expect(bridge.studySession({ type: 'next', documentId: id, answer: '초안' })).rejects.toThrow('저장');
    expect((await bridge.getStudyWorkspace(id)).session).toMatchObject({ passageIndex: 0, step: 'check' });
    vi.stubGlobal('localStorage', storage);
    await bridge.studySession({ type: 'next', documentId: id, answer: '초안' });
    const back = await createBrowserPreview().studySession({ type: 'resume', documentId: id, unitId: start.unitId, passageIndex: 0, answer: '' });
    expect(back.session).toMatchObject({ passageIndex: 0, step: 'check', answer: '초안' });
    expect(back.notes).toEqual([]);
  });
});
