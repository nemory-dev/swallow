import { describe, it, expect } from 'vitest';
import { figureBoxes, taggedBlocks } from '../native/windows-pdf/runtime.mjs';

const leaf = id => ({ type: 'content', id });
const cell = (id, column) => ({ role: 'TD', headers: [column], children: [leaf(id)] });
const row = (...children) => ({ role: 'TR', children });
const table = { role: 'Table', children: [
  row(...['A', 'B', 'C'].map(structId => ({ role: 'TH', structId, children: [leaf(structId)] }))),
  row(cell('a', 'A'), cell('c', 'C')), row(cell('d', 'A'), cell('e', 'B'), cell('f', 'C')),
] };
const content = Object.entries({ title: '성능 비교', A: '모델', B: '점수', C: '출처', c: '표 1', f: '표 2', a: '가', d: '나', e: '91' })
  .flatMap(([id, str]) => [{ type: 'beginMarkedContentProps', id }, { str }, { type: 'endMarkedContent' }]);
const tree = { role: 'Document', children: [{ role: 'H2', children: [leaf('title')] }, table] };
describe('PDF 구조와 표시 순서가 다른 경우', () => {
  it('머리글 연결로 순서를 맞추고 빈칸을 보존한다', () => {
    expect(taggedBlocks(tree, content)).toEqual([{ kind: 'heading', text: '성능 비교' },
      { kind: 'table', rows: [['모델', '점수', '출처'], ['가', '', '표 1'], ['나', '91', '표 2']] }]);
  });
  it('열이 모호하거나 누락된 본문이 있으면 이 쪽을 재구성하지 않는다', () => {
    const broken = structuredClone(tree);
    broken.children[1].children[1].children[1].headers = ['A'];
    expect(taggedBlocks(broken, content)).toBeNull();
    expect(taggedBlocks(tree, [...content, { str: '빠진 본문' }])).toBeNull();
    expect(taggedBlocks(null, content)).toBeNull();
  });
});

it('수식의 좌표를 쪽 비율로 바꾸고 중복이나 태그 없는 이미지는 제외한다', async () => {
  const { OPS, Util } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const ops = [];
  for (const id of [1, 2, 2, undefined]) {
    ops.push([OPS.save], [OPS.beginMarkedContentProps, ['Formula', id]],
      [OPS.transform, [50, 25, 0, 25, 25, 50]], [OPS.paintImageXObject], [OPS.endMarkedContent], [OPS.restore]);
  }
  const boxes = figureBoxes({ width: 100, height: 100, transform: [1, 0, 0, -1, 0, 100] },
    { fnArray: ops.map(op => op[0]), argsArray: ops.map(op => op[1]) }, { OPS, Util });
  expect(boxes.get(1)).toEqual([.25, 0, .5, .5]);
  expect(boxes.get(2)).toBeNull();
  expect(boxes.size).toBe(2);
  const figure = { role: 'Formula', alt: '식 1', children: [leaf('p1_mc1')] };
  expect(taggedBlocks(figure, [], boxes)).toEqual([{ kind: 'figure', alt: '식 1', box: boxes.get(1) }]);
});
