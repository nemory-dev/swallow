import { describe, expect, it } from 'vitest';
import { createPageQueue } from '../src/renderer/pdf-page-queue.js';

describe('개념에 있는 여러 쪽의 원본 그림', () => {
  it('한 쪽씩 읽어 앱의 동시 요청 제한에 걸리지 않고 같은 쪽은 한 번만 읽는다', async () => {
    const load = createPageQueue<number>(); let active = 0, most = 0; const read: number[] = [];
    const task = (page: number) => async () => {
      read.push(page); most = Math.max(most, ++active); await new Promise(resolve => setTimeout(resolve, 1)); active--; return page;
    };
    const requests = [1, 1, 2, 3, 4, 5].map(page => load(String(page), task(page)).promise);
    await expect(Promise.all(requests)).resolves.toEqual([1, 1, 2, 3, 4, 5]);
    expect(most).toBe(1); expect(read).toEqual([1, 2, 3, 4, 5]);
  });
  it('실패해도 다음 쪽을 읽고, 떠난 화면의 쪽은 읽지 않는다', async () => {
    const load = createPageQueue<number>(); const read: number[] = [];
    const failed = load('1', async () => { throw new Error('손상'); });
    const left = load('2', async () => { read.push(2); return 2; }), next = load('3', async () => { read.push(3); return 3; });
    left.release(); left.promise.catch(() => {});
    await expect(failed.promise).rejects.toThrow('손상');
    await expect(next.promise).resolves.toBe(3);
    expect(read).toEqual([3]);
    await expect(load('1', async () => 1).promise).resolves.toBe(1);
  });
});
