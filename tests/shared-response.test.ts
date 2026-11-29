import { describe, expect, it } from 'vitest';
import { allowedSharedResource, chatGPTShareUrl, sharedResponseDocument } from '../electron/shared-response.js';

const url = 'https://chatgpt.com/s/t_1234567890abcdef1234567890abcdef';
describe('ChatGPT 선택 응답 가져오기', () => {
  it('삭제된 공유 응답은 새 링크를 요청하는 별도 오류로 안내한다', () => {
    expect(() => sharedResponseDocument(url, { choices: [], blocks: [], unavailableReason: 'deleted' } as Parameters<typeof sharedResponseDocument>[1])).toThrow(expect.objectContaining({code:'public.shareDeleted'}));
  });
  it('별도 렌더러에서 전달한 크기 초과를 일반 접근 오류로 숨기지 않는다',()=>{
    expect(()=>sharedResponseDocument(url,{choices:[],blocks:[],failureReason:'size'} as Parameters<typeof sharedResponseDocument>[1])).toThrow(expect.objectContaining({code:'public.shareTooLarge'}));
  });
  it('가져오기 창은 공식 HTTPS 자원 읽기만 허용한다', () => {
    expect(allowedSharedResource(url,'GET')).toBe(true);
    expect(allowedSharedResource('https://cdn.platform.openai.com/deployments/dil/runner.html','GET')).toBe(true);
    for(const input of ['http://chatgpt.com/','https://chatgpt.com.evil.net/','https://127.0.0.1/','file:///etc/passwd','https://cdn.openai.com:444/','https://user@chatgpt.com/'])expect(allowedSharedResource(input,'GET')).toBe(false);
    for(const method of ['POST','PUT','DELETE','PATCH'])expect(allowedSharedResource(url,method)).toBe(false);
  });
  it('공개 공유 주소만 허용하고 쿼리와 앵커는 제거한다', () => {
    expect(chatGPTShareUrl(url + '?utm_source=copy#part')).toBe(url);
    expect(chatGPTShareUrl('https://chatgpt.com/share/12345678-1234-1234-1234-123456789abc')).toContain('/share/');
    for (const input of ['http://chatgpt.com/s/t_1234', 'https://chatgpt.com/c/private', 'https://chatgpt.com.evil.net/s/t_1234', 'https://name@chatgpt.com/s/t_1234', 'https://chatgpt.com:444/s/t_1234']) expect(() => chatGPTShareUrl(input)).toThrow();
  });
  it('응답이 여러 개면 본문을 합치지 않고 선택 목록만 반환한다', () => {
    const choices = [{ id: 'one', title: '첫 응답', preview: '첫 번째 설명' }, { id: 'two', title: '최종 정리', preview: '최종 내용' }];
    const result = sharedResponseDocument(url, { choices, blocks: [] });
    expect(result.source).toBe(''); expect(result.sharedResponses).toEqual(choices);
  });
  it('선택 응답의 문단·표·도식 순서와 텍스트 위치를 함께 보존한다', () => {
    const result = sharedResponseDocument(url, { choices: [{ id: 'two', title: '최종 정리', preview: '요약' }], selectedId: 'two', blocks: [
      { text: '# 최종 정리' }, { text: 'Jenkins → Docker', tree: {tag:'div', children:['Jenkins → Docker']}, width:700, height:100 }, { text: '마지막 요약' },
    ] });
    expect(result.title).toBe('최종 정리'); expect(result.source).toBe('# 최종 정리\n\nJenkins → Docker\n\n마지막 요약');
    expect(result.webBlocks).toHaveLength(1); const block = result.webBlocks![0]!;
    expect(result.source.slice(block.start,block.end)).toBe('Jenkins → Docker');
    expect(block.kind).toBe('rich'); expect(result.selectedResponseId).toBe('two');
  });
  it('빈 응답·사라진 선택·너무 긴 본문은 조용히 저장하지 않는다', () => {
    expect(() => sharedResponseDocument(url, {choices:[], blocks:[]})).toThrow();
    expect(() => sharedResponseDocument(url, {choices:[{id:'a',title:'A',preview:'A'}], selectedId:'missing',blocks:[{text:'A'}]})).toThrow();
    expect(() => sharedResponseDocument(url, {choices:[{id:'a',title:'A',preview:'A'}], selectedId:'a',blocks:[{text:'x'.repeat(1_000_001)}]})).toThrow();
  });
});
