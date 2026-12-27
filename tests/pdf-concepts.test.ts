import { expect, it } from 'vitest';
import { createDocument } from '../src/learning/document.js';
import { pdfSource } from '../src/learning/pdf.js';
import { readingConcepts, conceptBlocks } from '../src/learning/pdf-concepts.js';
import { applySessionAction, createStudySession, prepareStudyCompletion } from '../src/learning/session.js';

const heading = (text: string) => ({ kind: 'heading', text });
const prose = (text: string) => ({ kind: 'text', text });
const table = (key: string) => ({ kind: 'table', rows: [['용어','뜻'],[key,'같은 값']] });
function document(blocks: unknown[]) {
  const { pages, source } = pdfSource(blocks.map(() => ({ method: 'text', text: '기존 내용' })), blocks);
  return createDocument({ title: '예제', goal: '', source, pdf: { assetId: 'b'.repeat(64), pages } });
}

it('개념 안에 표와 해설을 함께 두고 쪽을 넘어가는 표의 중복 헤더만 숨긴다', () => {
  const doc = document([[heading('원리'),prose('두 값을 비교한다.'),table('A')],[table('B'),prose('이것이 차이다.'),heading('활용'),prose('새 개념입니다.')]]);
  const concepts = readingConcepts(doc);
  expect(concepts.map(c => c.units.length)).toEqual([4,1]);
  const blocks = conceptBlocks(doc, concepts[0]!, []);
  expect(blocks.map(b=>b.kind)).toEqual(['text','table','text']);
  const grid = blocks[1]!;
  if (grid.kind !== 'table') throw new Error();
  expect(grid.rows).toEqual([['용어','뜻'],['A','같은 값'],['B','같은 값']]);
  expect(doc.source.slice(grid.starts[2]!,grid.starts[2]!+6)).toBe('B\t같은 값');
  expect(doc.source).toBe(doc.units.map(u=>u.text).join(''));
  const session = createStudySession(doc, 'c'.repeat(64));
  const next = applySessionAction(doc,session,{ type:'next',documentId:doc.id });
  expect(next.unitId).toBe(doc.units[4]!.id);
  expect(applySessionAction(doc,next,{type:'previous',documentId:doc.id}).unitId).toBe(session.unitId);
  const completed = prepareStudyCompletion(doc,{...session,step:'check'},'답변');
  expect(completed.session.unitId).toBe(next.unitId);
  expect(completed.note.sourceExcerpt).toBe(doc.units[0]!.text);
});
it('그림은 앞 문장과 뒷 문장 사이에 삽입하고, 다른 표는 분리한다', () => {
  const doc = document([[heading('계산'),prose('먼저 읽기.'),prose('다음 설명.'),table('1'),prose('이어서'),table('2')]]);
  const at = doc.source.indexOf('다음 설명.');
  const blocks = conceptBlocks(doc,readingConcepts(doc)[0]!,[{page:1, offset:at,alt:'식',box:[0,0,1,1]}]);
  expect(blocks.map(b=>b.kind)).toEqual(['text','figure','text','table','text','table']);
  expect(blocks[2]!.start).toBe(at);
});
it('구조 태그가 없는 자료는 기존 구간과 이동을 유지한다', () => {
  expect(readingConcepts(document([null]))).toEqual([]);
});

it('같은 문장에서 여러 복습 카드를 저장해도 읽기 위치와 개별 일정이 유지된다', async () => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { LibraryStore } = await import('../electron/library.js');
  const root = await mkdtemp(join(tmpdir(), 'swallow-cards-'));
  const path = join(root, 'library.json');
  let store = new LibraryStore(path);
  try {
    await store.load();
    const doc = document([[heading('계산'),prose('첫 설명입니다.'),table('A'),prose('마지막 해석입니다.')]]);
    await store.addDocument(doc);
    const session = await store.updateStudySession(doc.id, (_, d, ref) => createStudySession(d,ref.sourceHash));
    const start = doc.source.indexOf('첫 설명');
    const input = { documentId: doc.id, unitId: session.unitId, start, end: start+4, quote: '첫 설명', question: '무엇?', answer: '답변' };
    const a = await store.savePdfCard(input);
    const b = await store.savePdfCard({...input,question:'왜?'});
    await expect(store.savePdfCard({...input,quote:'다른 값'})).rejects.toThrow();
    await store.scheduleNoteReview(a.id,'hard');
    expect(store.due('2099-01-01').map(r=>r.noteId)).toEqual([a.id]);
    store.close();
    store = new LibraryStore(path);
    await store.load();
    expect(store.studyWorkspace(doc.id).session).toEqual(session);
    expect(store.getStudyNote(a.id).sourceExcerpt).toBe('첫 설명');
    expect(store.getStudyNote(b.id).question).toBe('왜?');
    expect(store.studyWorkspace(doc.id).notes).toHaveLength(2);
  } finally { store.close(); await rm(root,{recursive:true,force:true}); }
});

it('같은 문장이 여러 번 나오면 뒤 문장으로 위치를 찾고 모호한 좌표는 건너뛴다', async () => {
  const { locateFigures } = await import('../electron/pdf.js');
  const doc = document([[heading('예시'), prose('공통.'), prose('공통.'), prose('결과.') ]]);
  const item = { before: '공통.', after: '결과.', alt: '그림', box: [.1,.2,.3,.4] };
  const placed = locateFigures(doc, [[item, { ...item, after: '' }, { ...item, box: [.5,.9,.2,.3] }]]);
  expect(placed.map(f => f.offset)).toEqual([doc.source.indexOf('결과.')]);
  expect(() => locateFigures(doc, [])).toThrow();
});
