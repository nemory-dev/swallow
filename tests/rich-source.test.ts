import { describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseHTML } from 'linkedom';
import { createDocument } from '../src/learning/document.js';
import { SourceExcerpt } from '../src/renderer/SourceExcerpt.js';
import { RichSource } from '../src/renderer/RichSource.js';
import { LanguageProvider } from '../src/renderer/LanguageContext.js';
import type { WebBlock } from '../src/shared/types.js';
import { maxWebImageBytes, validateWebBlocks } from '../src/learning/web-source.js';

const png = 'data:image/png;base64,iVBORw0KGgo=';
const block = (tree: unknown = { tag: 'div', children: ['Input → Output'] }) => ({
  kind: 'rich', start: 0, end: 14, text: 'Input → Output', tree, width: 900, height: 320,
});
function excerpt(rich: WebBlock, source: string, start = 0, text = source) {
  return renderToStaticMarkup(createElement(LanguageProvider, { preferences: { uiLocale: 'ko', responseLanguage: 'ko' }, manageDocument: false },
    createElement(SourceExcerpt, { doc: { id: 'original', source, webBlocks: [rich] }, start, text, className: 'source-text' })));
}

describe('선택 응답의 안전한 원본 표시', () => {
  it('읽기용 문단은 가져온 배경과 큰 여백을 없애고 저장 트리는 바꾸지 않는다', () => {
    const rich = block({ tag: 'p', style: { backgroundColor: 'rgb(250, 200, 100)', marginTop: '96px', marginBottom: '96px', paddingTop: '40px', color: 'rgb(255, 255, 255)' }, children: [block().text] });
    const original = structuredClone(rich);
    const html = excerpt(rich as WebBlock, rich.text);
    expect(html).not.toContain('96px');
    expect(html).not.toContain('250, 200, 100');
    expect(rich).toEqual(original);
  });
  it('코드 박스는 자연 높이·읽기 폭을 쓰되 코드의 공백과 줄바꿈을 보존한다', () => {
    const code = 'services:\n  api:\n\n    image: test';
    const rich = { ...block({ tag: 'div', style: { width: '900px', height: '3000px', paddingTop: '80px', borderRadius: '999px' }, children: [{ tag: 'pre', style: { width: '870px' }, children: [{ tag: 'code', children: [code] }] }] }), text: code, end: code.length };
    const html = excerpt(rich as WebBlock, code);
    const { document } = parseHTML(html);
    expect(document.querySelector('pre code')?.textContent).toBe(code);
    expect(html).not.toContain('height:3000px');
    expect(html).not.toContain('width:870px');
    expect(html).not.toContain('999px');
    expect(html).toContain('rich-source-code');
  });
  it('flex 배치와 SVG 도형을 원문 위치와 함께 보존한다', () => {
    const input = block({ tag: 'div', style: { display: 'flex', gap: '12px', color: 'rgb(10, 20, 30)' }, children: [
      { tag: 'span', children: ['Input'] },
      { tag: 'svg', attrs: { viewBox: '0 0 24 24', width: '24', height: '24' }, children: [
        { tag: 'path', attrs: { d: 'M2 12 L22 12', stroke: 'currentColor', 'stroke-width': '2' }, children: [] },
      ] },
      { tag: 'span', children: ['Output'] },
    ] });
    const [saved] = validateWebBlocks([input], input.text);
    expect(saved).toEqual(input);
    expect(saved).not.toBe(input);
  });

  it('표 병합 셀과 로컬 래스터 이미지를 허용한다', () => {
    const input = block({ tag: 'table', style: { borderCollapse: 'collapse' }, children: [
      { tag: 'tbody', children: [{ tag: 'tr', children: [
        { tag: 'td', attrs: { colspan: '2', rowspan: '1' }, children: [{ tag: 'img', attrs: { src: png, alt: 'diagram' }, children: [] }] },
      ] }] },
    ] });
    expect(validateWebBlocks([input], input.text)).toEqual([input]);
  });

  it.each(['script', 'style', 'iframe', 'a', 'form', 'input', 'foreignObject', 'use', 'animate', 'image'])('실행 또는 네트워크 태그 %s를 거절한다', tag => {
    const input = block({ tag, children: [] });
    expect(() => validateWebBlocks([input], input.text)).toThrow();
  });

  it.each([
    ['div', { onclick: 'alert(1)' }], ['div', { id: 'library' }], ['div', { name: 'submit' }],
    ['div', { style: 'color:red' }], ['svg', { href: 'https://example.com' }],
    ['path', { fill: 'url(https://example.com/image)' }], ['path', { fill: 'u\\72l(https://example.com)' }],
    ['img', { src: 'https://example.com/image.png' }], ['img', { src: 'data:image/svg+xml;base64,PHN2Zz4=' }],
    ['div', { src: png }], ['img', { src: png, srcset: 'https://example.com/image.png' }],
  ])('안전하지 않은 %s 속성을 거절한다: %j', (tag, attrs) => {
    const input = block({ tag, attrs, children: [] });
    expect(() => validateWebBlocks([input], input.text)).toThrow();
  });

  it.each([
    { position: 'fixed' }, { zIndex: '9999' }, { pointerEvents: 'none' }, { backgroundImage: 'url(https://example.com)' },
    { color: 'var(--remote)' }, { color: 'expression(alert(1))' }, { color: 'u\\72l(x)' },
    { color: '@import x' }, { fill: 'url(#anything)' }, { behavior: 'url(x)' },
    { color: 'URL\n(https://example.com)' },
  ])('실행·외부 참조·페이지 침범 스타일을 거절한다: %j', style => {
    const input = block({ tag: 'div', style, children: [] });
    expect(() => validateWebBlocks([input], input.text)).toThrow();
  });

  it.each([0, -1, NaN, Infinity, 1601])('원본 폭 %s를 거절한다', width => {
    expect(() => validateWebBlocks([{ ...block(), width }], block().text)).toThrow();
  });
  it.each([0, -1, NaN, Infinity, 60001])('원본 높이 %s를 거절한다', height => {
    expect(() => validateWebBlocks([{ ...block(), height }], block().text)).toThrow();
  });

  it('본문과 다른 텍스트 및 중첩 범위를 거절한다', () => {
    expect(() => validateWebBlocks([{ ...block(), text: 'Different text' }], block().text)).toThrow();
    expect(() => validateWebBlocks([block(), block()], block().text)).toThrow();
  });

  it('깊은 트리와 문서 전체 노드 상한을 거절한다', () => {
    let tree: unknown = 'text';
    for (let i = 0; i < 42; i++) tree = { tag: 'div', children: [tree] };
    expect(() => validateWebBlocks([block(tree)], block().text)).toThrow();
    const many = { tag: 'div', children: Array.from({ length: 11_000 }, () => 'x') };
    const first = block(many);
    const second = { ...block(many), start: 15, end: 29 };
    expect(() => validateWebBlocks([first], first.text)).not.toThrow();
    expect(() => validateWebBlocks([first, second], first.text + '\n' + second.text)).toThrow();
  });

  it('rich 블록은 600개까지 허용하고 기존 이미지·표 상한을 유지한다', () => {
    const source = 'x'.repeat(601);
    const blocks = Array.from({ length: 601 }, (_, index) => ({ ...block('x'), text: 'x', start: index, end: index + 1 }));
    expect(validateWebBlocks(blocks.slice(0, 600), source)).toHaveLength(600);
    expect(() => validateWebBlocks(blocks, source)).toThrow();
    expect(() => validateWebBlocks(Array.from({ length: 101 }, (_, i) => ({ kind: 'image', alt: 'x', start: i, end: i + 1 })), source)).toThrow();
  });

  it('여러 rich 블록의 JSON 바이트 상한을 합산한다', () => {
    const large = block({ tag: 'div', children: Array.from({ length: 2300 }, () => '가'.repeat(1000)) });
    expect(() => validateWebBlocks([large], large.text)).not.toThrow();
    expect(() => validateWebBlocks([large, { ...large, start: 15, end: 29 }], large.text + '\n' + large.text)).toThrow();
  });

  it('기존 이미지와 rich 내부 이미지의 바이트 상한을 함께 적용한다', () => {
    const dataUrl = 'data:image/png;base64,' + 'A'.repeat(Math.ceil(maxWebImageBytes / 3) * 4);
    const rich = block({ tag: 'div', children: [
      { tag: 'img', attrs: { src: dataUrl }, children: [] },
      { tag: 'img', attrs: { src: dataUrl }, children: [] },
    ] });
    expect(() => validateWebBlocks([rich], rich.text)).not.toThrow();
    const extra = { kind: 'image', start: 15, end: 16, alt: 'x', dataUrl };
    expect(() => validateWebBlocks([rich, extra], rich.text + '\nx')).toThrow();
  });

  it('React 요소로 SVG와 코드를 렌더링하고 원본 폭과 확대 버튼을 유지한다', () => {
    const rich = block({ tag: 'div', children: [
      { tag: 'pre', children: ['<script>alert(1)</script>'] },
      { tag: 'svg', attrs: { viewBox: '0 0 24 24' }, children: [
        { tag: 'path', attrs: { d: 'M2 12 L22 12', 'stroke-width': '2' }, children: [] },
      ] },
    ] });
    const doc = createDocument({ title: 'Original', source: rich.text, goal: '', sourceUrl: 'https://chatgpt.com/share/test', webBlocks: [rich as WebBlock] });
    const html = renderToStaticMarkup(createElement(LanguageProvider, { preferences: { uiLocale: 'ko', responseLanguage: 'ko' }, manageDocument: false },
      createElement(SourceExcerpt, { doc, start: 0, text: doc.source, className: 'source-text' })));
    expect(html).toContain('width:900px');
    expect(html).not.toContain('height:320px');
    expect(html).toContain('stroke-width="2"');
    expect(html).toContain('viewBox="0 0 24 24"');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('원본 크게 보기');
  });

  it('검증을 거치지 않은 잘못된 트리도 렌더링 시 텍스트로 복구한다', () => {
    const doc = createDocument({ title: 'Original', source: block().text, goal: '' });
    doc.webBlocks = [block({ tag: 'img', attrs: { src: 'https://example.com/tracker.png' }, children: [] }) as WebBlock];
    const html = renderToStaticMarkup(createElement(LanguageProvider, { preferences: { uiLocale: 'en', responseLanguage: 'en' }, manageDocument: false },
      createElement(SourceExcerpt, { doc, start: 0, text: doc.source, className: 'source-text' })));
    expect(html).toContain(doc.source);
    expect(html).not.toContain('tracker.png');
    expect(html).toContain('Showing its text.');
  });

  it.each(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'blockquote'])('%s 문단은 원본 typography를 유지하고 읽기 폭으로 줄바꿈한다', tag => {
    const rich = block({ tag, style: { width: '900px', minWidth: '900px', maxWidth: '900px', height: '320px', fontSize: '18px', fontWeight: '600', lineHeight: '28px' }, children: [block().text] });
    const html = excerpt(rich as WebBlock, rich.text);
    expect(html).not.toContain('rich-source-expand');
    expect(html).not.toContain('width:900px');
    expect(html).not.toContain('height:320px');
    expect(html).toContain('font-size:18px');
    expect(html).toContain('font-weight:600');
    expect(html).toContain('line-height:28px');
  });

  it('목록의 고정된 li·문단 폭도 해제하고 inline typography는 보존한다', () => {
    const rich = block({ tag: 'ul', style: { width: '900px' }, children: [
      { tag: 'li', style: { width: '868px' }, children: [{ tag: 'p', style: { width: '868px' }, children: [
        { tag: 'strong', style: { fontWeight: '700' }, children: [block().text] },
      ] }] },
    ] });
    const html = excerpt(rich as WebBlock, rich.text);
    expect(html).not.toContain('width:900px');
    expect(html).not.toContain('width:868px');
    expect(html).toContain('font-weight:700');
    expect(html).toContain('rich-source-scroll');
  });

  it.each([[0, 'Before. '], [8, 'Chosen passage.'], [23, ' After.']] as const)('문단 일부 %s부터 읽을 때 해당 원문 구간만 표시한다', (start, text) => {
    const source = 'Before. Chosen passage. After.';
    const rich = { ...block({ tag: 'p', children: [source] }), text: source, end: source.length };
    const html = excerpt(rich as WebBlock, source, start, text);
    const { document } = parseHTML(html);
    expect(document.querySelector('.source-text')?.textContent).toBe(source.slice(start, start + text.length));
    expect(html).not.toContain('rich-source-expand');
  });

  it('시각 블록과 그림을 포함한 인용문은 구간 경계에서도 원본 전체를 표시한다', () => {
    const rich = block({ tag: 'blockquote', children: [
      { tag: 'img', attrs: { src: png, alt: 'Input → Output' }, children: [] }, 'Input → Output',
    ] });
    const html = excerpt(rich as WebBlock, rich.text, 8, 'Output');
    expect(html).toContain('Input → Output');
    expect(html).toContain('width:900px');
    expect(html).toContain('rich-source-expand');
  });

  it.each(['YAML', 'text'])('%s 박스 중간을 읽어도 들여쓰기·빈 줄과 전체 박스를 유지한다', language => {
    const code = 'services:\n  api:\n    image: example\n\n  worker:\n    command: run';
    const source = `${language}\n\n${code}`;
    const rich = { ...block({ tag: 'div', style: { display: 'contents' }, children: [
      { tag: 'div', children: [language] },
      { tag: 'pre', style: { whiteSpace: 'pre', fontFamily: 'monospace' }, children: [{ tag: 'code', children: [code] }] },
    ] }), text: source, end: source.length };
    const html = excerpt(rich as WebBlock, source, source.indexOf('    image:'), '    image: example');
    const { document } = parseHTML(html);
    expect(document.querySelector('pre code')?.textContent).toBe(code);
    expect(document.querySelectorAll('pre')).toHaveLength(1);
    expect(document.querySelector('.source-text')?.textContent?.match(/image: example/g)).toHaveLength(1);
    expect(html).toContain('white-space:pre');
  });

  it('미리보기 form 안에서 확대·닫기 버튼이 자료 저장을 submit하지 않는다', async () => {
    const { window, document } = parseHTML('<!doctype html><html><body><div id="root"></div></body></html>');
    vi.stubGlobal('window', window);
    vi.stubGlobal('document', document);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    Object.defineProperty(window.HTMLElement.prototype, 'showModal', { configurable: true, value() { this.setAttribute('open', ''); } });
    Object.defineProperty(window.HTMLElement.prototype, 'close', { configurable: true, value() { this.removeAttribute('open'); this.dispatchEvent(new window.Event('close')); } });
    const container = document.getElementById('root')!;
    const root = createRoot(container);
    const submit = vi.fn();
    try {
      await act(async () => root.render(createElement(LanguageProvider, { preferences: { uiLocale: 'ko', responseLanguage: 'ko' }, manageDocument: false },
        createElement('form', { onSubmit: submit }, createElement(RichSource, { block: block() as Extract<WebBlock, { kind: 'rich' }> })))));
      const expand = container.querySelector('.rich-source-expand')!;
      expect(expand.getAttribute('type')).toBe('button');
      await act(async () => expand.dispatchEvent(new window.Event('click', { bubbles: true })));
      const close = container.querySelector('dialog button')!;
      expect(close.getAttribute('type')).toBe('button');
      await act(async () => close.dispatchEvent(new window.Event('click', { bubbles: true })));
      expect(submit).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
      delete (window.HTMLElement.prototype as unknown as Record<string, unknown>).showModal;
      delete (window.HTMLElement.prototype as unknown as Record<string, unknown>).close;
      vi.unstubAllGlobals();
    }
  });
});
