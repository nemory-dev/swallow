import { describe, it, expect } from 'vitest';
import { taggedBlocks } from '../native/windows-pdf/runtime.mjs';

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
