import { beforeEach, describe, expect, it, vi } from 'vitest';
const fake=vi.hoisted(()=>({clear:vi.fn(),window:vi.fn()}));
vi.mock('electron',()=>({BrowserWindow:fake.window,session:{fromPartition:()=>({clearStorageData:fake.clear})}}));
import { fetchChatGPTShare } from '../electron/chatgpt-share.js';
const url='https://chatgpt.com/s/t_1234567890abcdef';
beforeEach(()=>{vi.clearAllMocks();fake.clear.mockResolvedValue(undefined);});
describe('공유 응답 취소 경계',()=>{
  it('시작 전 취소된 가져오기는 브라우저를 만들지 않는다',async()=>{
    const controller=new AbortController();controller.abort();
    await expect(fetchChatGPTShare(url,undefined,controller.signal)).rejects.toMatchObject({code:'public.shareCancelled'});
    expect(fake.window).not.toHaveBeenCalled();expect(fake.clear).not.toHaveBeenCalled();
  });
  it('세션 초기화 중 취소돼도 취소된 창을 뒤늦게 열지 않는다',async()=>{
    const controller=new AbortController();fake.clear.mockImplementationOnce(async()=>{controller.abort();});
    await expect(fetchChatGPTShare(url,undefined,controller.signal)).rejects.toMatchObject({code:'public.shareCancelled'});
    expect(fake.window).not.toHaveBeenCalled();
  });
});
