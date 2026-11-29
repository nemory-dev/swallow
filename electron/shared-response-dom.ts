import type { SharedResponseCapture } from './shared-response.js';

/** Runs only inside the isolated, public-page renderer. No application bridge is exposed. */
export function captureSharedResponse(options: { responseId?: string; capture: boolean; tags: readonly string[]; attributes: readonly string[]; styles: readonly string[] }): SharedResponseCapture {
  try {
    const candidates = Array.from(document.querySelectorAll<HTMLElement>('[data-message-author-role="assistant"], [data-response-body]'))
      .filter(el => !el.parentElement?.closest('[data-message-author-role="assistant"], [data-response-body]'));
    const roots = candidates.filter(el => {
      if (el.matches('[data-message-author-role="assistant"]')) return true;
      const group = el.closest('[data-content-search-unit-key], [data-chatgpt-search-unit-key]');
      const key = group?.getAttribute('data-content-search-unit-key') ?? group?.getAttribute('data-chatgpt-search-unit-key');
      return !!key?.endsWith(':assistant');
    });
    // Match the site's explicit error only when there is no assistant content.
    // The same sentence can legitimately appear inside a response being studied.
    if (!roots.length && document.readyState === 'complete'
      && /이 공유된 메시지는 삭제되어 더 이상 볼 수 없습니다\.|This shared message was deleted and is no longer available\./i.test(document.body?.innerText ?? '')) {
      return {choices:[],blocks:[],unavailableReason:'deleted'};
    }
    const choices = roots.map((root, index) => ({
      id: root.getAttribute('data-response-body') || root.getAttribute('data-message-id') || `response-${index}`,
      title: (root.querySelector('h1,h2,h3')?.textContent || root.innerText.split('\n').find(text => text.trim()) || 'ChatGPT').trim().slice(0,160),
      preview: root.innerText.trim().slice(0,240),
    }));
    const selectedId = options.responseId ?? (choices.length === 1 ? choices[0]!.id : undefined);
    let hash = 2166136261;
    for (const root of roots) for (const char of root.innerHTML) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    const signature = String(hash);
    const pending = document.readyState !== 'complete' || roots.some(root => root.querySelector('[aria-busy="true"]')
      || Array.from(root.querySelectorAll('[data-dil-source-message-id]')).some(el => !el.querySelector('[data-dil-response]'))
      || Array.from(root.querySelectorAll('img')).some(img => img.complete === false))
      || Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).some(link => !link.sheet);
    if (!options.capture || !selectedId) return {choices, selectedId, signature, pending, blocks:[]};
    const index = choices.findIndex(choice => choice.id === selectedId);
    const root = roots[index];
    if (!root) return {choices, selectedId, blocks:[]};
    const content = root.querySelector<HTMLElement>('[data-dil-response]') ?? root.querySelector<HTMLElement>('[data-markdown-text-style="assistant-message"], .markdown') ?? root;
    const tags = new Set(options.tags), attributes = new Set(options.attributes);
    const sides = ['Top','Right','Bottom','Left'];
    const corners = ['TopLeft','TopRight','BottomLeft','BottomRight'];
    const styleShorthands: Record<string,string[]> = {
      margin: sides.map(side=>`margin${side}`), padding: sides.map(side=>`padding${side}`),
      border: ['borderWidth','borderStyle','borderColor',...sides.flatMap(side=>[`border${side}`,`border${side}Width`,`border${side}Style`,`border${side}Color`])],
      borderRadius: corners.map(corner=>`border${corner}Radius`),
      flex: ['flexGrow','flexShrink','flexBasis'], gap: ['rowGap','columnGap'],
    };
    for (const side of sides) styleShorthands[`border${side}`] = ['Width','Style','Color'].map(part=>`border${side}${part}`);
    let nodes = 0, bytes = 0;
    const encoder = new TextEncoder();
    function countBytes(value: unknown) {
      bytes += encoder.encode(JSON.stringify(value)).length;
      if (bytes > 8 * 1024 * 1024) throw new Error('share-size');
    }
    function tree(node: Node, depth = 0): import('../src/shared/types.js').RichNode | null {
      if (++nodes > 20000 || depth > 40) throw new Error('share-size');
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent || '';
        if (text.length > 1_000_000) throw new Error('share-size');
        countBytes(text); return text;
      }
      if (!(node instanceof Element)) return null;
      const tag = node.localName;
      if (['script','style','button','input','textarea','select','iframe','noscript','template','audio','video','title','desc'].includes(tag) || node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true') return null;
      if (tag === 'canvas' || (node.namespaceURI === 'http://www.w3.org/2000/svg' && !tags.has(tag))) throw new Error('share-unsupported');
      const computed = getComputedStyle(node);
      if (computed.display === 'none' || computed.visibility === 'hidden') return null;
      const children = Array.from(node.childNodes).map(child => tree(child,depth+1)).filter((child): child is NonNullable<typeof child> => child !== null);
      const attrs: Record<string,string> = {};
      for (const attr of Array.from(node.attributes)) {
        if (!attributes.has(attr.name)) continue;
        if (attr.value.length > (attr.name === 'src' ? 1_048_608 : 100_000)) throw new Error('share-size');
        if (attr.name === 'src' && !/^data:image\/(png|jpeg|webp|gif);base64,/.test(attr.value)) continue;
        if (/url\s*\(|javascript:|[\\<>]/i.test(attr.value)) continue;
        attrs[attr.name] = attr.value;
      }
      // SVG inside an <img> is already rendered by the isolated browser. Keep
      // its pixels, not executable SVG markup, in the offline document.
      if (tag === 'img' && !attrs.src && /^data:image\/svg\+xml[;,]/i.test(node.getAttribute('src') ?? '')) {
        const image = node as HTMLImageElement;
        if (image.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
          const rect = image.getBoundingClientRect();
          const scale = Math.min(Math.max(2,rect.width / image.naturalWidth * 2),
            4096 / Math.max(image.naturalWidth,image.naturalHeight), Math.sqrt(4_000_000 / (image.naturalWidth * image.naturalHeight)));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1,Math.floor(image.naturalWidth * scale));
          canvas.height = Math.max(1,Math.floor(image.naturalHeight * scale));
          try {
            const context = canvas.getContext('2d');
            if (context) { context.drawImage(image,0,0,canvas.width,canvas.height); attrs.src = canvas.toDataURL('image/png'); }
          } catch { /* A non-exportable image keeps the visible fallback below. */ }
          if (attrs.src && attrs.src.length > 1_048_608) throw new Error('share-size');
        }
      }
      const style: Record<string,string> = {};
      for (const key of options.styles) {
        const value = (computed as unknown as Record<string,string>)[key];
        if (key === 'height' && !['svg','img'].includes(tag)) continue;
        if (value && !['normal','none','auto','0px','0%','rgba(0, 0, 0, 0)'].includes(value)
          && value.length <= 500 && !/url\s*\(|var\s*\(|expression\s*\(|[@\\<>]/i.test(value)) style[key] = value;
      }
      // Computed shorthands already contain these longhand values. Keeping both
      // multiplies large responses without changing their rendered appearance.
      for (const [shorthand,longhands] of Object.entries(styleShorthands)) {
        if (style[shorthand]) for (const key of longhands) delete style[key];
      }
      // Widths of layout boxes are kept, but text should still wrap within its parent.
      if (tag === 'img' && !attrs.src) return node.getAttribute('alt') || '[Image unavailable]';
      countBytes({tag,attrs,style,children:[]});
      return {tag:tags.has(tag)?tag:'span', attrs, style, children};
    }
    function nodeText(node: import('../src/shared/types.js').RichNode): string {
      if (typeof node === 'string') return node;
      if (node.tag === 'br') return '\n';
      if (node.tag === 'img') return node.attrs?.alt || '[Image]';
      const text = node.children.map(nodeText).join(node.tag === 'tr' ? '\t' : '');
      return ['div','p','pre','li','blockquote','h1','h2','h3','h4','h5','h6','tr','ul','ol'].includes(node.tag) ? text + '\n' : text;
    }
    let layoutNodes = 0;
    function layoutRects(element: Element, depth = 0): DOMRect[] {
      if (++layoutNodes > 20000 || depth > 40) throw new Error('share-size');
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') return [];
      // display:contents has no box of its own. ChatGPT uses it around code
      // and text widgets; their first rendered descendants define the box.
      if (style.display === 'contents') return Array.from(element.children).flatMap(child=>layoutRects(child,depth+1));
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 ? [rect] : [];
    }
    const blocks: SharedResponseCapture['blocks'] = [];
    const elements = Array.from(content.childNodes);
    for (const item of elements) {
      if (item.nodeType === Node.TEXT_NODE) {
        const text = item.textContent?.trim();
        if (text) {if (text.length > 1_000_000) throw new Error('share-size'); countBytes(text); blocks.push({text});}
        continue;
      }
      if (!(item instanceof Element)) continue;
      const element = item as HTMLElement;
      if (getComputedStyle(element).display === 'none') continue;
      const target = element;
      const snapshot = tree(target);
      if (!snapshot) continue;
      let text = nodeText(snapshot).replace(/\n{3,}/g,'\n\n').trim();
      if (!text && !target.querySelector('img,svg')) continue;
      if (/^H[1-6]$/.test(target.tagName)) text = '#'.repeat(Number(target.tagName[1])) + ' ' + text;
      if (!text) text = '[Image]';
      const rects = layoutRects(target);
      if (!rects.length) {blocks.push({text});continue;}
      const width = rects.length === 1 ? rects[0]!.width : Math.max(...rects.map(rect=>rect.right)) - Math.min(...rects.map(rect=>rect.left));
      const height = rects.length === 1 ? rects[0]!.height : Math.max(...rects.map(rect=>rect.bottom)) - Math.min(...rects.map(rect=>rect.top));
      // Capture inherited canvas colour explicitly; transparent boxes must not turn black on black.
      if (typeof snapshot !== 'string') {
        let parent: Element | null = target;
        while (parent) {
          const color = getComputedStyle(parent).backgroundColor;
          if (color && color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') {snapshot.style = {...snapshot.style, backgroundColor: color}; break;}
          parent = parent.parentElement;
        }
      }
      if (width > 1600 || height > 60000) throw new Error('share-size');
      blocks.push({text, tree:snapshot, width:Math.ceil(width),height:Math.ceil(height)});
    }
    return {choices,selectedId,blocks};
  } catch (error) {
    // executeJavaScript otherwise replaces renderer exceptions with a generic
    // rejection, hiding the size error from the main process and the user.
    return {choices:[],blocks:[],failureReason:error instanceof Error && error.message === 'share-size' ? 'size' : 'unsupported'};
  }
}
