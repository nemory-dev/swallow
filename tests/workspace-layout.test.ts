import { describe, expect, it } from 'vitest';
import { defaultPanels, parsePanels, visiblePanels, resizedPanel } from '../src/renderer/workspace-layout.js';

describe('학습 화면 패널 배치', () => {
  it('저장된 폭과 접힘을 읽고 잘못된 데이터는 기본값으로 복구한다', () => {
    expect(parsePanels('{broken')).toEqual(defaultPanels);
    expect(parsePanels(JSON.stringify({ left: 300, right: 400, leftClosed: true, rightClosed: false }))).toEqual({ left: 300, right: 400, leftClosed: true, rightClosed: false });
    expect(parsePanels(JSON.stringify({ left: -100, right: 9999, leftClosed: false, rightClosed: false }))).toEqual(defaultPanels);
  });
  it('좁은 창의 자동 접힘은 저장된 사용자 선택을 변경하지 않는다', () => {
    const saved = { ...defaultPanels };
    expect(visiblePanels(saved, 700)).toMatchObject({ leftClosed: true, rightClosed: true });
    expect(visiblePanels(saved, 1100)).toMatchObject({ leftClosed: false, rightClosed: true });
    expect(saved).toEqual(defaultPanels);
    expect(visiblePanels(saved, 1600)).toEqual(saved);
  });
  it('드래그와 키보드 조절은 패널 최소·최대 폭을 넘지 않는다', () => {
    expect(resizedPanel('left', -50)).toBe(190);
    expect(resizedPanel('right', 5000)).toBe(560);
    expect(resizedPanel('left', 280)).toBe(280);
  });
});
