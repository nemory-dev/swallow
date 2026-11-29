import { createElement, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { maxRichDepth, maxRichNodes, validateRichBlock } from '../learning/rich-source.js';
import type { RichNode, WebBlock } from '../shared/types.js';
import { useLanguage } from './LanguageContext.js';

type RichBlock = Extract<WebBlock, { kind: 'rich' }>;
const textBlocks = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'blockquote']);
const textNodes = new Set([...textBlocks, 'li', 'span', 'strong', 'em', 'b', 'i', 'u', 's', 'small', 'sub', 'sup', 'code', 'br']);

export function isRichTextBlock(block: RichBlock): boolean {
  if (typeof block.tree !== 'string' && !textBlocks.has(block.tree?.tag)) return false;
  let count = 0;
  const textOnly = (node: RichNode, depth: number): boolean => {
    if (++count > maxRichNodes || depth > maxRichDepth) return false;
    if (typeof node === 'string') return true;
    return Boolean(node) && textNodes.has(node.tag) && Array.isArray(node.children)
      && !['flex', 'inline-flex', 'grid', 'inline-grid'].includes(node.style?.display ?? '')
      && node.children.every(child => textOnly(child, depth + 1));
  };
  return textOnly(block.tree, 1);
}

type Presentation = 'original' | 'prose' | 'code' | 'table' | 'image' | 'diagram';
function presentation(block: RichBlock): Presentation {
  if (isRichTextBlock(block)) return 'prose';
  const tags = new Set<string>();
  const visit = (node: RichNode) => { if (typeof node !== 'string') { tags.add(node.tag); node.children.forEach(visit); } };
  visit(block.tree);
  if (tags.has('pre') && !tags.has('svg') && !tags.has('table')) return 'code';
  if (tags.has('table') && !tags.has('svg')) return 'table';
  if (typeof block.tree !== 'string' && block.tree.tag === 'img') return 'image';
  return 'diagram';
}
function renderNode(node: RichNode, key: number, mode: Presentation = 'original', root = false): ReactNode {
  if (typeof node === 'string') return node;
  const props: Record<string, unknown> = { key };
  for (const [name, value] of Object.entries(node.attrs ?? {})) {
    const reactName = name === 'colspan' ? 'colSpan' : name === 'rowspan' ? 'rowSpan'
      : name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
    props[reactName] = value;
  }
  if (node.style) props.style = node.style;
  if (mode !== 'original' && mode !== 'diagram') {
    const style = { ...node.style };
    for (const name of Object.keys(style)) {
      if (/^(margin|padding|background|boxShadow|color|borderColor|width|minWidth|maxWidth|height|minHeight|maxHeight)/.test(name)) delete style[name];
      if (mode === 'code' && name.startsWith('border')) delete style[name];
    }
    props.style = { ...style, width: 'auto', minWidth: '0', maxWidth: '100%', height: 'auto', minHeight: '0', maxHeight: 'none' };
    if (mode === 'code' && (node.tag === 'pre' || node.tag === 'code')) props.style = { ...props.style as object, whiteSpace: 'pre', overflowWrap: 'normal' };
    if (mode === 'image') props.style = { ...props.style as object, display: 'block', objectFit: 'contain' };
  } else if (mode === 'diagram' && root) {
    props.style = { ...node.style, margin: '0', marginTop: '0', marginBottom: '0' };
  }
  if (node.tag === 'img') props.loading = 'lazy';
  return createElement(node.tag, props, ...node.children.map((child, index) => renderNode(child, index, mode)));
}

export function RichSource({ block }: { block: RichBlock }) {
  const { t, formatNumber } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(100);
  const preview = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  const safe = useMemo(() => {
    try { return validateRichBlock(block, block.text); }
    catch { return null; }
  }, [block]);
  useEffect(() => { if (expanded) dialog.current?.showModal(); }, [expanded]);
  useEffect(() => {
    const element = preview.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => { if (entry) setFit(Math.min(1, Math.max(.75, entry.contentRect.width / block.width))); });
    observer.observe(element); return () => observer.disconnect();
  }, [block.width]);
  if (!safe) return <div className="rich-source-fallback"><p className="small-copy" role="status">{t('document.richUnavailable')}</p>{block.text}</div>;
  const mode = presentation(safe);
  const original = (scale = 100) => <div className="rich-source-canvas" style={{ width: safe.width, zoom: scale / 100 }}>{renderNode(safe.tree, 0)}</div>;
  const reading = <div className="rich-source-canvas" style={{ width: mode === 'diagram' ? safe.width : '100%', zoom: mode === 'diagram' ? fit : 1 }}>{renderNode(safe.tree, 0, mode, true)}</div>;
  if (mode === 'prose') return <div className="web-source-rich rich-source-prose"><div className="rich-source-scroll">{reading}</div></div>;
  return <div className={`web-source-rich rich-source-${mode}`}>
    <button type="button" className="text-button rich-source-expand" onClick={() => { setZoom(100); setExpanded(true); }}>{t('document.richExpand')} ↗</button>
    <div ref={preview} className="rich-source-scroll" tabIndex={0} aria-label={t('document.richTitle')}>{reading}</div>
    {expanded && <dialog ref={dialog} className="rich-source-dialog" aria-label={t('document.richTitle')} onClose={() => setExpanded(false)}>
      <div className="rich-source-toolbar"><strong>{t('document.richTitle')}</strong>
        <label>{t('document.richZoom')} <input aria-label={t('document.richZoom')} type="range" min={50} max={200} step={25} value={zoom} onChange={event => setZoom(Number(event.target.value))} /> {formatNumber(zoom)}%</label>
        <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>{t('common.close')}</button>
      </div>
      <div className="rich-source-scroll" tabIndex={0} aria-label={t('document.richTitle')}>{original(zoom)}</div>
    </dialog>}
  </div>;
}
