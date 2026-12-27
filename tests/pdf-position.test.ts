import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PdfStore } from '../electron/pdf.js';
import { createDocument } from '../src/learning/document.js';
import { pdfSource } from '../src/learning/pdf.js';
import { passageBoxes, type PdfTextItem } from '../src/learning/pdf-position.js';

const line = (text: string, row: number): PdfTextItem => [text, 0.1, row / 10, 0.8, 0.05];
const page = [
  line('Agent memory has been touted as a growing area.', 1),
  line('We present HINDSIGHT, a memory archi-', 2),
  line('tecture that treats agent memory as structured.', 3),
  line('On LongMemEval an open model improves accuracy.', 4),
];
describe('PDF 쪽에서 지금 읽을 부분 찾기', () => {
  it('줄바꿈·하이픈·공백이 달라도 해당 줄만 표시한다', () => {
    const boxes = passageBoxes(page, 'We present HINDSIGHT,  a memory architecture\nthat treats agent memory as structured. ', 0.3);
    expect(boxes.map(box => box[1])).toEqual([0.2, 0.3]);
    expect(boxes[0]![0]).toBeCloseTo(0.1); expect(boxes[0]![2]).toBeCloseTo(0.8);
  });
  it('줄 중간에서 시작하면 앞 글자는 표시하지 않는다', () => {
    const [box] = passageBoxes([line('First sentence ends. Second sentence begins', 1)], 'Second sentence begins', 0.5);
    expect(box![0]).toBeGreaterThan(0.4); expect(box![0] + box![2]).toBeCloseTo(0.9);
  });
  it('같은 문장이 반복되면 쪽 안의 순서에 가까운 쪽을 고른다', () => {
    const repeated = [line('Hindsight Technical Report', 1), line('unrelated words fill this line', 5), line('Hindsight Technical Report', 9)];
    expect(passageBoxes(repeated, 'Hindsight Technical Report', 0)[0]![1]).toBe(0.1);
    expect(passageBoxes(repeated, 'Hindsight Technical Report', 1)[0]![1]).toBe(0.9);
  });
  it('절반도 맞지 않으면 틀린 곳을 표시하지 않는다', () => {
    expect(passageBoxes(page, 'We present HINDSIGHT, a memory but everything after this point is entirely different text that is not on the page', 0.3)).toEqual([]);
    expect(passageBoxes(page, '없는 문장입니다. 이 쪽에 나오지 않습니다.', 0)).toEqual([]);
    expect(passageBoxes([], 'We present HINDSIGHT', 0)).toEqual([]);
    expect(passageBoxes(page, '  \n', 0)).toEqual([]);
  });
  it('자모가 분리된 한글과 합자를 맞춘다', () => {
    expect(passageBoxes([line('기억 구조의 e\ufb03ciency'.normalize('NFD'), 2)], '기억 구조의 efficiency', 0)).toHaveLength(1);
  });
});

const roots: string[] = [];
afterEach(async () => { for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true }); });
async function setup(reply: string, method: 'text' | 'ocr' = 'text') {
  const root = await mkdtemp(join(tmpdir(), 'swallow-position-')); roots.push(root);
  const bytes = Buffer.from('%PDF-1.4 fixture'), assetId = createHash('sha256').update(bytes).digest('hex');
  await mkdir(join(root, 'pdf')); await writeFile(join(root, 'pdf', assetId + '.pdf'), bytes);
  const log = join(root, 'calls');
  const script = join(root, 'worker.mjs');
  await writeFile(script, `import{appendFileSync,writeFileSync}from'node:fs';appendFileSync(${JSON.stringify(log)},process.argv.slice(2).filter((_,i)=>i!==1).join(' ')+'\\n');writeFileSync(3,JSON.stringify(${reply}));`);
  const store = new PdfStore(join(root, 'pdf'), '/missing', { command: process.execPath, args: [script], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, resultFd: 3 });
  const extracted = pdfSource([{ text: page.map(item => item[0]).join('\n'), method }, { text: '둘째 쪽 원문입니다.', method: 'text' }]);
  const doc = createDocument({ title: '논문', goal: '', source: extracted.source, pdf: { assetId, pages: extracted.pages } });
  return { store, doc, calls: async () => (await readFile(log, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean) };
}
const found = JSON.stringify({ ok: true, value: page });
describe('보관한 PDF의 위치 조회', () => {
  it('앱이 붙인 쪽 제목을 빼고 찾으며 같은 쪽은 한 번만 읽는다', async () => {
    const { store, doc, calls } = await setup(found);
    const end = doc.source.indexOf('We present');
    expect((await store.passage(doc, 0, end)).map(box => box[1])).toEqual([0.1]);
    expect((await store.passage(doc, end, doc.source.indexOf('On Long'))).map(box => box[1])).toEqual([0.2, 0.3]);
    expect(await calls()).toEqual(['text 1']);
  });
  it('글자 좌표가 없는 OCR 쪽은 도구를 부르지 않는다', async () => {
    const { store, doc, calls } = await setup(found, 'ocr');
    expect(await store.passage(doc, 0, 40)).toEqual([]);
    expect(await calls()).toEqual([]);
  });
  it('여러 쪽에 걸치거나 잘못된 범위를 거절한다', async () => {
    const { store, doc } = await setup(found);
    for (const [start, end] of [[0, doc.source.length], [-1, 5], [5, 5], [0.5, 9], [0, 10 ** 9]] as const)
      await expect(store.passage(doc, start, end)).rejects.toThrow('위치');
  });
  it('잘못된 좌표는 버리고, 실패한 조회는 다시 시도한다', async () => {
    const bad = await setup(JSON.stringify({ ok: true, value: [['We present HINDSIGHT', null, 0, 1, 1], ['We present HINDSIGHT', 0, 0, 1, 9], 'x'] }));
    const at = bad.doc.source.indexOf('We present');
    expect(await bad.store.passage(bad.doc, at, at + 20)).toEqual([]);
    const failed = await setup(JSON.stringify({ ok: false, error: 'invalid' }));
    await expect(failed.store.passage(failed.doc, 0, 40)).rejects.toThrow('손상');
    await expect(failed.store.passage(failed.doc, 0, 40)).rejects.toThrow('손상');
    expect(await failed.calls()).toHaveLength(2);
  });
});
