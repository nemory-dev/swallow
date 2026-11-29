import { describe, expect, it } from 'vitest';
import { answerWithSearch, readSearchResponse } from '../electron/source-question-search.js';
import { questionSourceUrl } from '../src/learning/source-question.js';
import type { CoachRequest, SourceQuestionInput } from '../src/shared/types.js';

const selection: SourceQuestionInput = { documentId: 'doc', unitId: 'unit-0', start: 0, end: 5, quote: '회상한다.', question: '새 연구는?', webSearch: true };
const message = (text: string, annotations: unknown[] = []) => ({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text, annotations }] });
describe('구간 질문의 검색 경계', () => {
  it('검색이 실행되지 않으면 사용했다고 표시하지 않는다', () => {
    expect(readSearchResponse({ output: [message('본문에 있는 답변')] }, '본문에 있는 답변')).toEqual({ text: '본문에 있는 답변', webSearch: { searched: false, citations: [] } });
  });
  it('검색 없이 만들어진 인용이나 완료 본문과 다른 스트림을 거절한다', () => {
    expect(() => readSearchResponse({ output: [message('본문', [{ type: 'url_citation', url: 'https://example.com/', title: 'source', start_index: 0, end_index: 2 }])] }, '본문')).toThrow();
    expect(() => readSearchResponse({ output: [message('다른 본문')] }, '본문')).toThrow();
    expect(() => readSearchResponse(undefined, '본문')).toThrow();
  });
  it('여러 텍스트 블록의 출처 위치를 전체 답변에 맞춘다', () => {
    const parsed = readSearchResponse({ output: [{ type: 'web_search_call', status: 'completed' }, message('본문 '), message('근거 [1]', [{ type: 'url_citation', url: 'https://example.com/', title: '근거', start_index: 3, end_index: 6 }])] }, '본문 근거 [1]');
    expect(parsed.webSearch?.citations[0]).toMatchObject({ start: 6, end: 9 });
  });
  it('한 인용 위치의 여러 출처를 모두 보존한다', () => {
    const citations = ['https://example.com/a', 'https://example.com/b'].map(url => ({ type: 'url_citation', url, title: '근거', start_index: 3, end_index: 6 }));
    expect(readSearchResponse({ output: [{ type: 'web_search_call', status: 'completed' }, message('본문 [1]', citations)] }, '본문 [1]').webSearch?.citations).toHaveLength(2);
  });
  it.each(['file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,abc', 'https://user:secret@example.com', 'https://example.com/\n'])('외부 출처의 위험한 주소를 거절한다: %s', url => {
    expect(() => questionSourceUrl(url)).toThrow();
  });
  it('취소는 응답을 따르지 않는 제공자도 즉시 종료하고 같은 신호를 전달한다', async () => {
    const controller = new AbortController(); let request: CoachRequest | undefined;
    const pending = answerWithSearch({ streamResponse: input => { request = input; return new Promise(() => {}); } }, selection, 'chatgpt:test', 'ko', controller.signal);
    const rejected = expect(pending).rejects.toThrow('취소'); controller.abort(); await rejected;
    expect(request?.signal?.aborted).toBe(true);
  });
  it('외부 검색 메타데이터가 없으면 성공 답변으로 반환하지 않는다', async () => {
    await expect(answerWithSearch({ streamResponse: async () => ({ text: '검색한 것처럼 보이는 답변' }) }, selection, 'chatgpt:test', 'ko', new AbortController().signal)).rejects.toThrow();
  });
});
