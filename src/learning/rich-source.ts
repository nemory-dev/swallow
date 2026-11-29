import type { RichNode, WebBlock } from '../shared/types.js';

export const RICH_TAGS: readonly string[] = Object.freeze([
  'div', 'p', 'span', 'strong', 'em', 'b', 'i', 'u', 's', 'small', 'sub', 'sup',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'br', 'hr', 'pre', 'code', 'ul', 'ol', 'li',
  'blockquote', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'img',
  'svg', 'path', 'g', 'line', 'rect', 'circle', 'ellipse', 'polyline', 'polygon', 'text', 'tspan',
]);
export const RICH_STYLE_PROPERTIES: readonly string[] = Object.freeze([
  'display', 'boxSizing', 'width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight',
  'flex', 'flexGrow', 'flexShrink', 'flexBasis', 'flexDirection', 'flexWrap',
  'alignItems', 'alignSelf', 'alignContent', 'justifyContent', 'justifyItems', 'justifySelf', 'order',
  'gap', 'rowGap', 'columnGap', 'gridTemplateColumns', 'gridTemplateRows', 'gridAutoFlow',
  'gridAutoColumns', 'gridAutoRows', 'gridColumn', 'gridRow',
  'margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft',
  'padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'border', 'borderWidth', 'borderStyle', 'borderColor', 'borderRadius',
  'borderTop', 'borderRight', 'borderBottom', 'borderLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
  'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
  'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius',
  'borderCollapse', 'borderSpacing', 'tableLayout', 'verticalAlign',
  'color', 'backgroundColor', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant',
  'lineHeight', 'letterSpacing', 'wordSpacing', 'whiteSpace', 'textAlign', 'textIndent',
  'textDecorationLine', 'textDecorationStyle', 'textDecorationColor', 'textTransform',
  'overflowWrap', 'wordBreak', 'listStyleType', 'listStylePosition', 'objectFit', 'objectPosition',
  'fill', 'stroke', 'strokeWidth', 'strokeLinecap', 'strokeLinejoin', 'strokeDasharray', 'opacity',
]);
export const RICH_ATTRIBUTES: readonly string[] = Object.freeze([
  'alt', 'title', 'src', 'colspan', 'rowspan', 'width', 'height',
  'viewBox', 'preserveAspectRatio', 'd', 'x', 'y', 'x1', 'x2', 'y1', 'y2',
  'cx', 'cy', 'r', 'rx', 'ry', 'points', 'transform', 'dx', 'dy',
  'fill', 'fill-rule', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity',
  'opacity', 'text-anchor', 'dominant-baseline', 'vector-effect',
]);

export const maxRichBlocks = 600;
export const maxRichNodes = 20_000;
export const maxRichDepth = 40;
export const maxRichBytes = 8 * 1024 * 1024;
// Shared by rich trees and the pre-existing standalone image blocks.
export const maxWebImageBytes = 768 * 1024;
export const maxWebImagesBytes = 1536 * 1024;
export const maxWebImageDataLength = Math.ceil(maxWebImageBytes / 3) * 4 + 32;
const imageData = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
const unsafeCss = /(?:url|var|expression|image-set|paint)\s*\(|[@\\;{}<>]|\/\*|\*\/|[\u0000-\u0008\u000b\u000c\u000e-\u001f]/i;
const tags = new Set(RICH_TAGS);
const styles = new Set(RICH_STYLE_PROPERTIES);
const attributes = new Set(RICH_ATTRIBUTES);
const svgTags = new Set(['svg', 'path', 'g', 'line', 'rect', 'circle', 'ellipse', 'polyline', 'polygon', 'text', 'tspan']);
const encoder = new TextEncoder();
const invalid = () => new Error('저장된 원본 표·도식 정보가 잘못되었거나 표시 제한을 초과했습니다.');
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object'
  && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

export interface RichValidationBudget { nodes: number; bytes: number; imageBytes: number }

export function rasterImageBytes(value: unknown): number {
  if (typeof value !== 'string' || value.length > maxWebImageDataLength || !imageData.test(value)) throw invalid();
  const encoded = value.slice(value.indexOf(',') + 1);
  if (encoded.length % 4 !== 0) throw invalid();
  const bytes = encoded.length / 4 * 3 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0);
  if (bytes > maxWebImageBytes) throw invalid();
  return bytes;
}

export function validateRichBlock(value: unknown, original: string,
  budget: RichValidationBudget = { nodes: 0, bytes: 0, imageBytes: 0 }): Extract<WebBlock, { kind: 'rich' }> {
  if (!record(value) || value.kind !== 'rich' || typeof value.text !== 'string' || value.text !== original
    || !Number.isSafeInteger(value.start) || !Number.isSafeInteger(value.end)
    || (value.start as number) < 0 || (value.end as number) - (value.start as number) !== original.length || !original.length
    || typeof value.width !== 'number' || !Number.isFinite(value.width) || value.width <= 0 || value.width > 1600
    || typeof value.height !== 'number' || !Number.isFinite(value.height) || value.height <= 0 || value.height > 60_000) throw invalid();
  const addBytes = (count: number) => { if ((budget.bytes += count) > maxRichBytes) throw invalid(); };
  const jsonBytes = (item: unknown) => encoder.encode(JSON.stringify(item)).length;
  // Count each serialized piece before descending; no unbounded JSON.stringify on untrusted trees.
  addBytes(jsonBytes({ kind: 'rich', start: value.start, end: value.end, text: value.text, width: value.width, height: value.height, tree: null }) - 4);
  const visit = (node: unknown, depth: number, inSvg: boolean): RichNode => {
    if (++budget.nodes > maxRichNodes || depth > maxRichDepth) throw invalid();
    if (typeof node === 'string') {
      if (node.length > maxRichBytes) throw invalid();
      addBytes(jsonBytes(node));
      return node;
    }
    if (!record(node) || Object.keys(node).some(key => !['tag', 'attrs', 'style', 'children'].includes(key))
      || typeof node.tag !== 'string' || !tags.has(node.tag) || !Array.isArray(node.children)
      || node.children.length > maxRichNodes) throw invalid();
    const tag = node.tag;
    const svg = svgTags.has(tag);
    if ((svg && tag !== 'svg' && !inSvg) || (inSvg && !svg)) throw invalid();
    if (['img', 'br', 'hr'].includes(tag) && node.children.length) throw invalid();
    const result: Exclude<RichNode, string> = { tag, children: [] };
    for (const key of ['attrs', 'style'] as const) {
      const values = node[key];
      if (values === undefined) continue;
      if (!record(values) || Object.keys(values).length > (key === 'attrs' ? attributes.size : styles.size)) throw invalid();
      const normalized: Record<string, string> = {};
      for (const [name, entry] of Object.entries(values)) {
        if (typeof entry !== 'string' || !(key === 'attrs' ? attributes : styles).has(name)) throw invalid();
        if (key === 'style') {
          if (!entry.length || entry.length > 1000 || unsafeCss.test(entry)) throw invalid();
        } else if (name === 'src') {
          if (tag !== 'img') throw invalid();
          if ((budget.imageBytes += rasterImageBytes(entry)) > maxWebImagesBytes) throw invalid();
        } else if (name === 'alt' || name === 'title') {
          if ((name === 'alt' && tag !== 'img') || entry.length > 2000) throw invalid();
        } else if (name === 'colspan' || name === 'rowspan') {
          if (!['th', 'td'].includes(tag) || !/^[1-9]\d{0,2}$/.test(entry) || Number(entry) > 100) throw invalid();
        } else {
          if ((!svg && !(tag === 'img' && ['width', 'height'].includes(name)))
            || entry.length > (name === 'd' || name === 'points' ? 100_000 : 1000)
            || unsafeCss.test(entry) || /(?:https?:|data:|javascript:)/i.test(entry)) throw invalid();
        }
        normalized[name] = entry;
      }
      result[key] = normalized;
    }
    addBytes(jsonBytes(result) + Math.max(0, node.children.length - 1));
    result.children = node.children.map(child => visit(child, depth + 1, svg));
    return result;
  };
  return { kind: 'rich', start: value.start as number, end: value.end as number, text: value.text,
    width: value.width, height: value.height, tree: visit(value.tree, 1, false) };
}
