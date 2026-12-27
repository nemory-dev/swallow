import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
export class PdfFailure extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = code => { throw new PdfFailure(code); };
export const pdfFactoryDirectory = directory => directory.replaceAll('\\', '/').replace(/\/+$/, '') + '/';

/** Require local bundled languages before starting OCR; no cache or CDN fallback. */
export async function ocrLanguages(directory) {
  for (const code of ['kor', 'eng']) {
    const path = join(directory, `${code}.traineddata.gz`);
    try {
      const info = await stat(path);
      if (!info.isFile() || info.size < 100 || info.size > 16_000_000) fail('resources');
      const data = await readFile(path);
      if (data[0] !== 31 || data[1] !== 139) fail('resources');
    } catch { fail('resources'); }
  }
  return ['kor', 'eng'];
}

function image(page, document, longest) {
  const size = page.getViewport({ scale: 1 });
  if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width <= 0 || size.height <= 0) fail('pageSize');
  const viewport = page.getViewport({ scale: Math.min(longest / Math.max(size.width, size.height), 4) });
  const width = Math.max(1, Math.floor(viewport.width)), height = Math.max(1, Math.floor(viewport.height));
  if (width * height > 6_000_000) fail('pageSize');
  const result = document.canvasFactory.create(width, height);
  return { ...result, viewport };
}
async function render(page, document, longest, format) {
  const { canvas, context, viewport } = image(page, document, longest);
  try {
    await page.render({ canvasContext: context, viewport, background: 'rgb(255,255,255)' }).promise;
    const bytes = await canvas.encode(format, format === 'jpeg' ? 85 : undefined);
    if (bytes.length > 6_000_000) fail('render');
    return bytes;
  } finally { document.canvasFactory.destroy({ canvas, context }); }
}

// Resolve marked content in the accessibility tree's reading order. Never infer
// missing columns from spaces: rejected pages retain the platform extraction.
export function taggedBlocks(tree, items, figures) {
  if (!tree || !Array.isArray(items) || items.length > 100000) return null;
  const stack = [], marked = new Map(), blocks = [];
  for (const item of items) {
    if (item.type === 'beginMarkedContent' || item.type === 'beginMarkedContentProps') {
      stack.push(item);
    } else if (item.type === 'endMarkedContent') {
      if (!stack.pop()) return null;
    } else if ((item.str || item.hasEOL) && !stack.some(tag => tag.tag === 'Artifact')) {
      const id = stack.findLast(tag => tag.id)?.id;
      if (!id && item.str.trim()) return null;
      if (!id) continue;
      const value = marked.get(id) ?? '';
      marked.set(id, value + item.str + (item.hasEOL ? '\n' : ''));
    }
    if (stack.length > 128) return null;
  }
  if (stack.length) return null;
  // Line wraps in Korean may split a word or precede a particle. Preserve explicit spaces.
  const clean = text => text
    .replace(/([가-힣a-zA-Z0-9)])\n(?=(?:은|는|이|가|을|를|로|에서|으로|에|에도|와|과|의|도|만)(?:\s|[.,]|$))/gu, '$1')
    .replace(/([가-힣])\n(?=[가-힣])/gu, (_, last) => /[은는이가을를의에로와과한된할지다]/u.test(last) ? last + ' ' : last)
    .replace(/-\n(?=[a-zA-Z])/gu, '-')
    .replace(/([0-9])\n(?=[0-9])/gu, '$1')
    .replace(/\s+/gu, ' ').trim();
  const consume = node => {
    if (node.type === 'content') {
      const text = marked.get(node.id) ?? '';
      marked.delete(node.id);
      return text;
    }
    return (node.children ?? []).map(consume).join('');
  };
  function tableBlock(node) {
    const lines = [];
    function visit(group) {
      if (group.role === 'TR') lines.push(group.children);
      else for (const child of group.children ?? []) visit(child);
    }
    visit(node);
    const headers = lines.shift();
    if (!headers || headers.length < 2 || headers.length > 64 || headers.some(cell => cell.role !== 'TH' || cell.rowSpan > 1 || cell.colSpan > 1)) return false;
    const keys = headers.map(h => h.structId);
    if (new Set(keys.filter(Boolean)).size !== keys.filter(Boolean).length) return false;
    const labels = headers.map(cell => clean(consume(cell)));
    if (!labels.some(Boolean)) return false;
    const rows = [labels];
    for (const cells of lines) {
      const row = Array(headers.length).fill('');
      const assigned = new Set();
      for (const [index, cell] of cells.entries()) {
        if (!['TD', 'TH'].includes(cell.role) || cell.rowSpan > 1 || cell.colSpan > 1) return false;
        const matches = (cell.headers ?? []).map(id => keys.indexOf(id)).filter(col => col >= 0);
        const col = matches.length === 1 ? matches[0] : !cell.headers?.length && cells.length === keys.length ? index : -1;
        if (col < 0 || assigned.has(col)) return false;
        assigned.add(col);
        row[col] = clean(consume(cell));
      }
      // The tree can contain the empty shells of rows on another page.
      if (row.some(Boolean)) rows.push(row);
    }
    if (rows.length < 2) return false;
    blocks.push({ kind: 'table', rows });
    return true;
  }
  function walk(node) {
    if (node.role === 'Table') return tableBlock(node);
    if (figures && ['Figure', 'Formula'].includes(node.role)) {
      const ids = (node.children ?? []).filter(c => c.type === 'content').map(c => Number(c.id.match(/_mc(\d+)$/)?.[1]));
      for (const id of ids) {
        const box = figures.get(id);
        if (box) blocks.push({ kind: 'figure', box, alt: clean(String(node.alt ?? '')).slice(0, 1000) });
      }
    }
    const heading = /^H[1-6]?$/.test(node.role);
    if (heading || ['P', 'LI', 'Caption', 'Code', 'Formula', 'Figure'].includes(node.role) || node.type === 'content') {
      const text = clean(consume(node));
      if (text) blocks.push({ kind: heading ? 'heading' : 'text', text });
      return true;
    }
    return (node.children ?? []).every(walk);
  }
  if (!walk(tree) || !blocks.length || [...marked.values()].some(text => text.trim())) return null;
  return blocks;
}

// Walk graphics state in display order. The MCID links a painted object to
// its position in the logical reading order, independently of page breaks.
export function figureBoxes(viewport, operators, { OPS, Util }) {
  const saved = [], tags = [], boxes = new Map();
  let matrix = viewport.transform;
  for (const [i, op] of operators.fnArray.entries()) {
    const args = operators.argsArray[i];
    if (op === OPS.save) saved.push(matrix);
    else if (op === OPS.restore) matrix = saved.pop();
    else if (op === OPS.transform) matrix = Util.transform(matrix, args);
    else if (op === OPS.beginMarkedContentProps || op === OPS.beginMarkedContent) tags.push(args?.[1]);
    else if (op === OPS.endMarkedContent) tags.pop();
    else if (op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject) {
      const id = tags.findLast(Number.isInteger);
      if (id === undefined) continue;
      const [a,b,c,d,e,f] = matrix;
      const x = [e,e+a,e+c,e+a+c].map(v => v / viewport.width);
      const y = [f,f+b,f+d,f+b+d].map(v => v / viewport.height);
      const left = Math.max(0, Math.min(...x)), top = Math.max(0, Math.min(...y));
      const width = Math.min(1, Math.max(...x)) - left, height = Math.min(1, Math.max(...y)) - top;
      if (boxes.has(id)) boxes.set(id, null); // Multiple paints cannot be isolated reliably.
      else if (width > 0.01 && height > 0.01) boxes.set(id, [left, top, width, height]);
    }
  }
  return boxes;
}

async function figureAnchors(page, tree, pdf) {
  const hasFigure = node => ['Figure','Formula'].includes(node.role) || node.children?.some(hasFigure);
  if (!tree || !hasFigure(tree)) return [];
  const boxes = figureBoxes(page.getViewport({ scale: 1 }), await page.getOperatorList(), pdf);
  const blocks = taggedBlocks(tree, (await page.getTextContent({ includeMarkedContent: true })).items, boxes);
  if (!blocks) return [];
  return blocks.flatMap((block, i) => {
    if (block.kind !== 'figure') return [];
    const before = blocks.slice(0, i).findLast(b => b.kind !== 'figure');
    const after = blocks.slice(i + 1).find(b => b.kind !== 'figure');
    return [{ box: block.box, alt: block.alt, before: (before?.text ?? before?.rows?.at(-1).join('\t') ?? '').slice(-100),
      after: (after?.text ?? after?.rows?.[0].join('\t') ?? '').slice(0, 100) }];
  });
}

// Text runs as fractions of the upright, cropped page. Never includes page images.
async function textItems(page, pdf) {
  const view = page.getViewport({ scale: 1 }), result = [];
  if (!(view.width > 0) || !(view.height > 0)) fail('pageSize');
  const scale = Math.hypot(view.transform[0], view.transform[1]);
  const clamp = value => Math.min(1, Math.max(0, value));
  let size = 0;
  for (const item of (await page.getTextContent()).items) {
    if (typeof item.str !== 'string' || !item.str.trim()) continue;
    const [a, b, c, d, x, y] = pdf.Util.transform(view.transform, item.transform);
    const along = Math.hypot(a, b) || 1, up = Math.hypot(c, d), width = item.width * scale;
    const xs = [], ys = [];
    for (const [w, h] of [[0, -.22], [width, -.22], [0, .78], [width, .78]]) {
      xs.push(x + a / along * w + c * h); ys.push(y + b / along * w + d * h);
    }
    const left = clamp(Math.min(...xs) / view.width), top = clamp(Math.min(...ys) / view.height);
    const box = [left, top, clamp(Math.max(...xs) / view.width) - left, clamp(Math.max(...ys) / view.height) - top];
    if (!up || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0) continue;
    size += item.str.length + 60;
    if (size > 1_800_000) fail('textLimit');
    result.push([item.str, ...box.map(value => Math.round(value * 1e5) / 1e5)]);
  }
  return result;
}

export async function processPdf(command, path, pageNumber) {
  if (!['inspect', 'render', 'text', 'structure', 'figures', 'links'].includes(command) || typeof path !== 'string' ||
      (['render', 'text'].includes(command) && (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 600))) fail('request');
  let bytes;
  try {
    const info = await stat(path);
    if (!info.isFile() || !info.size) fail('invalid');
    if (info.size > 256_000_000) fail('size');
    bytes = await readFile(path);
    if (bytes.length > 256_000_000) fail('size');
    if (!bytes.subarray(0, 1024).includes(Buffer.from('%PDF-'))) fail('invalid');
  } catch (error) { if (error instanceof PdfFailure) throw error; fail('invalid'); }
  let pdf, runtime;
  try {
    runtime = dirname(require.resolve('pdfjs-dist/package.json'));
    pdf = await import(pathToFileURL(join(runtime, 'legacy/build/pdf.mjs')).href);
  } catch { fail('resources'); }
  let task;
  try {
    task = pdf.getDocument({
      data: new Uint8Array(bytes), cMapUrl: pdfFactoryDirectory(join(runtime, 'cmaps')), cMapPacked: true,
      standardFontDataUrl: pdfFactoryDirectory(join(runtime, 'standard_fonts')), wasmUrl: pdfFactoryDirectory(join(runtime, 'wasm')),
      isEvalSupported: false, enableXfa: false, useSystemFonts: false, useWorkerFetch: false,
      isOffscreenCanvasSupported: false, maxImageSize: 16_000_000, canvasMaxAreaInBytes: 24_000_000, verbosity: 0,
    });
  } catch { fail('resources'); }
  let document, ocr;
  try {
    document = await task.promise;
    if (document.numPages < 1 || document.numPages > 600) fail('pages');
    const metadata = await document.getMetadata();
    if (metadata.info?.EncryptFilterName) fail('encrypted');
    if (command === 'structure' || command === 'figures' || command === 'links') {
      const result = [];
      let size = 0;
      for (let i = 1; i <= document.numPages; i++) {
        const page = await document.getPage(i);
        let blocks = null;
        try {
          if (command === 'links') {
            blocks = [...new Set((await page.getAnnotations()).map(a => a.url).filter(url =>
              typeof url === 'string' && url.length <= 2048 && /^https?:\/\//i.test(url)))].slice(0, 100);
          } else {
          const tree = await page.getStructTree();
          if (command === 'figures') blocks = await figureAnchors(page, tree, pdf);
          else if (tree) blocks = taggedBlocks(tree, (await page.getTextContent({ includeMarkedContent: true })).items);
          }
        } catch {
          // Broken or excessively deep structure must not prevent reading the page.
          blocks = null;
        } finally { page.cleanup(); }
        size += JSON.stringify(blocks).length;
        if (size > 1800000) fail('textLimit');
        result.push(blocks);
      }
      return result;
    }
    if (command === 'text') {
      if (pageNumber > document.numPages) fail('request');
      return await textItems(await document.getPage(pageNumber), pdf);
    }
    if (command === 'render') {
      if (pageNumber > document.numPages) fail('request');
      const page = await document.getPage(pageNumber);
      return `data:image/jpeg;base64,${(await render(page, document, 2400, 'jpeg')).toString('base64')}`;
    }
    const pages = []; let length = 0;
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if (typeof item.str !== 'string') continue;
        text += item.str + (item.hasEOL ? '\n' : ' ');
        if (length + text.length + 100 > 1_000_000) fail('textLimit');
      }
      text = text.trim(); let method = 'text';
      if (!text) {
        if (!ocr) {
          const localData = join(here, 'tessdata');
          const languages = await ocrLanguages(localData);
          const { createWorker, OEM } = require('tesseract.js');
          ocr = await createWorker(languages, OEM.LSTM_ONLY, {
            cacheMethod: 'none', gzip: true,
            langPath: localData,
            workerPath: require.resolve('tesseract.js/src/worker-script/node/index.js'),
            corePath: dirname(require.resolve('tesseract.js-core/package.json')),
            logger: () => {}, errorHandler: () => {},
          });
        }
        try { text = (await ocr.recognize(await render(page, document, 1800, 'png'))).data.text.trim(); }
        catch { fail('ocr'); }
        method = text ? 'ocr' : 'empty';
      }
      length += text.length + 100;
      if (length > 1_000_000) fail('textLimit');
      pages.push({ text, method });
      page.cleanup();
    }
    return pages;
  } catch (error) {
    if (error instanceof PdfFailure) throw error;
    if (error?.name === 'PasswordException') fail('encrypted');
    fail('invalid');
  } finally {
    if (ocr) await ocr.terminate();
    await task.destroy();
  }
}
