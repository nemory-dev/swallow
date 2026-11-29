import { describe, expect, it } from 'vitest';
import { locateSourceSelection } from '../src/renderer/source-selection.js';

describe('화면 선택을 원문에 연결', () => {
  it('DOM 줄바꿈을 원문 공백에 대응시키되 원문 자체는 그대로 반환한다', () => {
    expect(locateSourceSelection('앞\nA  B\nC\n뒤', 'A B C', 2, 9)).toEqual({ start: 2, end: 8, quote: 'A  B\nC' });
  });
  it('같은 문장이 반복되면 추측하지 않고 블록 범위를 사용한다', () => {
    expect(locateSourceSelection('반복 반복', '반복', 0, 5)).toBeNull();
    expect(locateSourceSelection('반복 반복', '반복', 3, 5)).toEqual({ start: 3, end: 5, quote: '반복' });
  });
  it('원문에 없는 선택·빈 선택·범위를 벗어난 값은 거부한다', () => {
    expect(locateSourceSelection('원문', '버튼', 0, 2)).toBeNull();
    expect(locateSourceSelection('원문', ' ', 0, 2)).toBeNull();
    expect(locateSourceSelection('원문', '원문', -1, 2)).toBeNull();
  });
});
