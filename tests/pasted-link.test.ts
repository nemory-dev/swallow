import { describe, expect, it } from 'vitest';
import { pastedLink } from '../src/learning/reading.js';

describe('자료 추가 입력칸의 링크 판별', () => {
  it('앞뒤 공백을 뺀 http(s) 주소 하나를 링크로 본다', () => {
    expect(pastedLink('  https://react.dev/learn\n')).toBe('https://react.dev/learn');
    expect(pastedLink('HTTP://example.com/a?b=1#c')).toBe('HTTP://example.com/a?b=1#c');
  });
  it('주소가 들어 있는 글은 원문으로 둔다', () => {
    for (const text of ['https://react.dev/learn 읽기', '참고: https://react.dev', 'https://a.com\nhttps://b.com', '', '   ', '일반 원문'])
      expect(pastedLink(text)).toBeUndefined();
  });
  it('다른 형식의 주소와 너무 긴 주소는 링크로 보내지 않는다', () => {
    for (const text of ['file:///etc/hosts', 'javascript:alert(1)', 'react.dev/learn', 'https://', 'https://a.com/' + 'x'.repeat(4096)])
      expect(pastedLink(text)).toBeUndefined();
  });
});
