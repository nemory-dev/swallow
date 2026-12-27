import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, link, writeFile, readFile, rename, rm, lstat, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { scanFigures, scanSource, type ScanPage, validScan } from '../src/learning/pdf-scan.js';
import { MAX_PDF_BYTES, MAX_PDF_PAGES, pdfSource } from '../src/learning/pdf.js';
import { passageBoxes, type PdfBox, type PdfTextItem } from '../src/learning/pdf-position.js';
import type { AddDocumentInput, PdfFigure, PdfPage, PdfResources, StudyDocument } from '../src/shared/types.js';

export interface PdfLaunch { command: string; args: string[]; env?: NodeJS.ProcessEnv; resultFd: 3 }
const pdfErrors: Record<string, string> = {
  cancelled: 'PDF 작업을 취소했습니다.',
  invalid: 'PDF가 손상되었거나 읽을 수 없습니다. 파일 권한과 형식을 확인하세요.',
  encrypted: '암호화된 PDF는 지원하지 않습니다. 암호가 없는 사본을 선택하세요.',
  pages: 'PDF는 1~600쪽까지 지원합니다. 파일을 나누어 가져오세요.',
  textLimit: 'PDF 추출 원문은 100만 자 이내여야 합니다. 파일을 나누어 가져오세요.',
  render: 'PDF 페이지 이미지가 너무 큽니다.',
  pageSize: 'PDF 페이지 크기가 잘못되었습니다.',
  size: 'PDF 파일은 256MB 이내로 선택해 주세요.',
  ocr: 'PDF 텍스트/OCR 처리에 실패했습니다. 원본을 확인하고 다시 시도하세요.',
  resources: 'PDF 처리 도구가 없습니다. 앱 전체를 다시 설치하고 파일 권한을 확인하세요.',
  request: 'PDF 처리 요청이 잘못되었습니다.',
};
export function runPdfHelper(executable: string | PdfLaunch, args: string[], signal?: AbortSignal, timeout = 120_000, maxBytes = 10_000_000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new Error('PDF 작업을 취소했습니다.')); return; }
    const framed = typeof executable !== 'string';
    const child = framed
      ? spawn(executable.command, [...executable.args, ...args], { shell: false, windowsHide: true, env: executable.env, stdio: ['ignore', 'ignore', 'pipe', 'pipe'] })
      : spawn(executable, args, { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const output = framed ? child.stdio[3] as import('node:stream').Readable : child.stdout!;
    let bytes = 0; const chunks: Buffer[] = []; let stderr = ''; let finished = false;
    const finish = (error?: Error, value?: unknown) => {
      if (finished) return;
      finished = true; clearTimeout(timer); signal?.removeEventListener('abort', abort);
      if (error) { child.kill('SIGKILL'); reject(error); } else resolve(value);
    };
    const abort = () => finish(new Error('PDF 작업을 취소했습니다.'));
    const timer = setTimeout(() => finish(new Error('PDF 처리 시간이 초과되었습니다. 파일을 작은 단위로 나누어 다시 시도하세요.')), timeout);
    signal?.addEventListener('abort', abort, { once: true });
    output.on('data', (chunk: Buffer) => { bytes += chunk.length; if (bytes > maxBytes) finish(new Error('PDF 처리 결과가 제한을 초과했습니다.')); else chunks.push(chunk); });
    output.on('error', () => finish(new Error('PDF 처리 결과를 읽을 수 없습니다.')));
    child.stderr!.on('data', chunk => { if (stderr.length < 2000) stderr += String(chunk).slice(0, 2000 - stderr.length); });
    child.on('error', () => finish(new Error('PDF 처리 도구가 없습니다. 앱 전체를 다시 설치하고 파일 권한을 확인하세요.')));
    child.on('close', code => {
      if (finished) return;
      if (framed) {
        try {
          const frame = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (code === 0 && frame?.ok === true && Object.hasOwn(frame, 'value')) finish(undefined, frame.value);
          else if (frame?.ok === false) finish(new Error(typeof frame.error === 'string' && Object.hasOwn(pdfErrors, frame.error) ? pdfErrors[frame.error] : 'PDF 처리에 실패했습니다. 파일 손상과 권한을 확인하세요.'));
          else finish(new Error('PDF 처리 결과를 읽을 수 없습니다.'));
        } catch { finish(new Error('PDF 처리 결과를 읽을 수 없습니다.')); }
        return;
      }
      if (code !== 0) { finish(new Error(/[가-힣]/.test(stderr) ? stderr.slice(0, 400) : 'PDF 처리에 실패했습니다. 파일 손상과 권한을 확인하세요.')); return; }
      try { finish(undefined, JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { finish(new Error('PDF 처리 결과를 읽을 수 없습니다.')); }
    });
  });
}
// Write failures must not read as a problem with the user's chosen file.
function storing<T>(operation: Promise<T>): Promise<T> {
  return operation.catch(() => { throw new Error('PDF 원본을 저장하지 못했습니다. 저장 폴더 권한과 디스크 여유 공간을 확인하세요.'); });
}
// Stream into the digest and a private staging file in one pass.
async function copyAndHash(path: string, signal?: AbortSignal, target?: string) {
  const file = await open(path, 'r');
  try {
    const info = await file.stat();
    if (!info.isFile()) throw new Error('PDF 일반 파일을 선택하세요.');
    if (info.size > MAX_PDF_BYTES) throw new Error(pdfErrors.size);
    const output = target ? await storing(open(target, 'wx', 0o600)) : undefined;
    try {
      const digest = createHash('sha256');
      let size = 0;
      for await (const chunk of file.createReadStream({ highWaterMark: 1024 * 1024, autoClose: false })) {
        signal?.throwIfAborted();
        if (!size && !chunk.subarray(0, 1024).includes(Buffer.from('%PDF-'))) throw new Error(pdfErrors.invalid);
        size += chunk.length;
        if (size > MAX_PDF_BYTES) throw new Error(pdfErrors.size);
        digest.update(chunk);
        if (output) await storing(output.writeFile(chunk));
      }
      if (!size || size !== info.size) throw new Error(pdfErrors.invalid);
      return digest.digest('hex');
    } finally { await output?.close(); }
  } finally { await file.close(); }
}
type Progress = (value: { completed: number; total: number; preview: string[] }) => void;

// Resume only complete pages from the same asset and extraction version.
async function inspectBook(helper: string, path: string, cache: string, total: number, signal: AbortSignal, progress?: Progress) {
  const pages: ScanPage[] = [];
  let chars = 0;
  await storing(mkdir(cache, { recursive: true, mode: 0o700 }));
  if (!(await lstat(cache)).isDirectory()) throw new Error(pdfErrors.invalid);
  const name = (i: number) => join(cache, String(i) + '.json');
  async function cached(i: number) {
    try {
      const info = await lstat(name(i));
      if (!info.isFile() || info.size > 4_000_000) return;
      const data: unknown = JSON.parse(await readFile(name(i), 'utf8'));
      if (validScan(data)) return data;
    } catch (error) {
      if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  async function extract(start: number, end: number) {
    const batch = await runPdfHelper(helper, ['batch', path, String(start), String(end)], signal);
    if (!Array.isArray(batch) || batch.length !== end - start || !batch.every(validScan)) throw new Error(pdfErrors.invalid);
    for (const [i, page] of batch.entries()) {
      const final = name(start + i), tmp = final + '.' + randomUUID();
      try {
        await storing(writeFile(tmp, JSON.stringify(page), { flag: 'wx', mode: 0o600 }));
        await storing(rename(tmp, final));
      } finally { await rm(tmp, { force: true }); }
    }
  }
  while (pages.length < total) {
    signal.throwIfAborted();
    const start = pages.length;
    let page = await cached(start);
    if (!page) {
      let end = start + 1;
      while (end < Math.min(start + 12, total) && !(await cached(end))) end++;
      try { await extract(start, end); }
      catch (error) {
        signal.throwIfAborted();
        if (end === start + 1) throw error;
        for (let i = start; i < end; i++) await extract(i, i + 1);
      }
      page = await cached(start);
    }
    if (!page) throw new Error(pdfErrors.ocr);
    chars += page.text.length + 100;
    if (chars > 1_000_000) throw new Error(pdfErrors.textLimit);
    pages.push(page);
    if (pages.length % 12 === 0 || pages.length === total) {
      progress?.({ completed: pages.length, total, preview: pages.slice(-12).map(p => p.text.slice(0, 5000)) });
    }
  }
  return pages;
}

async function verifyAsset(path: string, assetId: string, signal?: AbortSignal) {
  try {
    if (await copyAndHash(path, signal) !== assetId) throw new Error('mismatch');
  } catch {
    if (signal?.aborted) throw new Error('PDF 작업을 취소했습니다.');
    throw new Error('보관한 PDF 원본이 없거나 변경되었습니다. library.json과 pdf 폴더를 함께 백업한 뒤 원본을 확인하세요.');
  }
}
// Match the surrounding source, never guess locations from the page number alone.
export function locateFigures(doc: StudyDocument, layout: unknown): PdfFigure[] {
  const pages = doc.pdf?.pages;
  if (!pages || !Array.isArray(layout) || layout.length !== pages.length) throw new Error('PDF 추출 결과가 잘못되었습니다.');
  const figures: PdfFigure[] = [];
  for (const [i, page] of pages.entries()) {
    const list = layout[i];
    if (!Array.isArray(list) || list.length > 100) continue;
    const source = doc.source.slice(page.start, page.end);
    const unique = (s: string) => s && source.indexOf(s) === source.lastIndexOf(s) ? source.indexOf(s) : -1;
    for (const item of list) {
      if (!item || typeof item.alt !== 'string' || typeof item.before !== 'string' || typeof item.after !== 'string' ||
        !Array.isArray(item.box) || item.box.length !== 4 || !item.box.every((v: unknown) => typeof v === 'number' && v >= 0 && v <= 1)) continue;
      const [x, y, w, h] = item.box;
      if (!w || !h || x+w > 1.00001 || y+h > 1.00001) continue;
      const before = unique(item.before), after = unique(item.after);
      let local = before >= 0 ? before + item.before.length : after;
      if (item.before.includes('\t') && after >= 0) local = after;
      if (!item.before && !item.after && !page.segments && source.length < 200) local = 0;
      if (local < 0 || local >= source.length || (after >= 0 && local > after)) continue;
      figures.push({ page: page.page, offset: page.start + local, alt: item.alt.slice(0, 1000), box: item.box });
    }
  }
  return figures.sort((a, b) => a.offset - b.offset);
}

export class PdfStore {
  private figureCache?: { assetId: string; data: Promise<unknown> };
  private linkCache?: { assetId: string; data: Promise<unknown> };
  async resources(doc: StudyDocument): Promise<PdfResources> {
    const result: PdfResources = { links: [], aids: {}, descriptions: {} };
    if (!doc.pdf || doc.pdf.pages.some(p => p.scan)) return result;
    const { assetId } = doc.pdf;
    const path = this.path(assetId);
    await verifyAsset(path, assetId);
    // Reviewed reading aids are local supplements, keyed to the immutable
    // text as well as the asset. Never apply one to a different extraction.
    try {
      const file = path + '.study.json';
      const info = await lstat(file);
      if (info.isFile() && info.size < 500_000) {
        const data = JSON.parse(await readFile(file, 'utf8'));
        if (data.digest === createHash('sha256').update(doc.source).digest('hex')) {
          for (const unit of doc.units) {
            const aid = data.aids?.[unit.id];
            if (typeof aid?.text === 'string' && Array.isArray(aid.related)) result.aids[unit.id] = {
              text: aid.text.slice(0, 1500), related: aid.related.filter((id: unknown) => doc.units.some(u => u.id === id)).slice(0, 8),
            };
          }
          for (const [offset, text] of Object.entries(data.descriptions ?? {})) {
            if (/^\d+$/.test(offset) && typeof text === 'string') result.descriptions[offset] = text.slice(0,1000);
          }
        }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('PDF reading aids unavailable');
    }
    if (this.structureWorker) {
      if (this.linkCache?.assetId !== assetId) {
        const data = runPdfHelper(this.structureWorker, ['links', path], undefined, 45_000);
        this.linkCache = { assetId, data };
        void data.catch(() => { if (this.linkCache?.data === data) this.linkCache = undefined; });
      }
      const pages = await this.linkCache.data;
      if (Array.isArray(pages)) pages.forEach((list, i) => {
        if (!Array.isArray(list)) return;
        for (const url of list) {
          if (typeof url !== 'string' || !URL.canParse(url)) continue;
          const link = new URL(url);
          if (['https:', 'http:'].includes(link.protocol) && !link.username && !link.password) result.links.push({ page: i+1, url });
        }
      });
    }
    return result;
  }
  async figures(doc: StudyDocument): Promise<PdfFigure[]> {
    if (doc.pdf?.pages.some(p => p.scan)) return scanFigures(doc);
    if (!doc.pdf?.pages.some(p => p.segments) || !this.structureWorker) return [];
    const { assetId } = doc.pdf;
    const path = this.path(assetId);
    await verifyAsset(path, assetId);
    if (this.figureCache?.assetId !== assetId) {
      const data = runPdfHelper(this.structureWorker, ['figures', path], undefined, 45_000);
      this.figureCache = { assetId, data };
      void data.catch(() => { if (this.figureCache?.data === data) this.figureCache = undefined; });
    }
    return locateFigures(doc, await this.figureCache.data);
  }
  private readonly textCache = new Map<string, Promise<PdfTextItem[]>>();
  /** Where a passage sits on its page. Empty when the page has no usable text positions. */
  async passage(doc: StudyDocument, start: number, end: number): Promise<PdfBox[]> {
    const page = doc.pdf?.pages.find(p => start >= p.start && end <= p.end);
    if (!doc.pdf || !page || !Number.isInteger(start) || !Number.isInteger(end) || start >= end) throw new Error('PDF에서 찾을 위치가 잘못되었습니다.');
    if (page.method !== 'text' || page.scan || !this.structureWorker) return [];
    const { assetId } = doc.pdf, worker = this.structureWorker, key = `${assetId}:${page.page}`;
    let items = this.textCache.get(key);
    if (!items) {
      const path = this.path(assetId);
      items = verifyAsset(path, assetId).then(() => runPdfHelper(worker, ['text', path, String(page.page)], undefined, 20_000))
        .then(value => (Array.isArray(value) ? value : []).filter((item): item is PdfTextItem => Array.isArray(item) && item.length === 5 && typeof item[0] === 'string' &&
          item.slice(1).every(n => typeof n === 'number' && n >= 0 && n <= 1)));
      this.textCache.set(key, items);
      while (this.textCache.size > 4) this.textCache.delete(this.textCache.keys().next().value!);
      void items.catch(() => { if (this.textCache.get(key) === items) this.textCache.delete(key); });
    }
    // The app adds this heading to untagged pages; it is not printed on the page.
    const heading = page.segments ? 0 : `# PDF ${page.page}쪽\n\n`.length;
    const from = Math.max(start, page.start + heading);
    return passageBoxes(await items, doc.source.slice(from, end), (from - page.start) / (page.end - page.start));
  }
  private rendering: Promise<unknown> = Promise.resolve();
  private pending = 0;
  private readonly cache = new Map<string, string>();
  constructor(private readonly directory: string, private readonly executable: string | PdfLaunch, private readonly structureWorker?: PdfLaunch) {}
  private path(assetId: string) {
    if (!/^[a-f0-9]{64}$/.test(assetId)) throw new Error('PDF 원본 ID가 잘못되었습니다.');
    return join(this.directory, `${assetId}.pdf`);
  }
  async studyCopy(doc: StudyDocument, signal: AbortSignal) {
    const pdf = doc.pdf;
    if (!pdf || !this.structureWorker || pdf.pages.some(p => p.segments)) return null;
    const path = this.path(pdf.assetId);
    await verifyAsset(path, pdf.assetId, signal);
    const layout = await runPdfHelper(this.structureWorker, ['structure', path], signal, 30_000);
    const extracted = pdf.pages.map(p => ({
      method: p.method, text: doc.source.slice(p.start, p.end).replace(/^# PDF \d+쪽\n\n/, ''),
    }));
    const { source, pages } = pdfSource(extracted, layout);
    if (!pages.some(p => p.segments)) return null;
    return { source, pdf: { assetId: pdf.assetId, pages } };
  }
  async import(path: string, title: string, signal: AbortSignal, progress?: Progress): Promise<{ input: AddDocumentInput; rollback: () => Promise<void> }> {
    signal.throwIfAborted();
    await storing(mkdir(this.directory, { recursive: true }));
    const temporary = join(this.directory, randomUUID() + '.tmp');
    let assetId: string;
    try {
      assetId = await copyAndHash(path, signal, temporary);
    } catch (error) {
      await rm(temporary, { force: true });
      if (error instanceof Error && /[가-힣]/.test(error.message)) throw error;
      throw new Error('PDF 파일을 읽을 수 없습니다. 파일 권한을 확인하세요.');
    }
    const destination = this.path(assetId);
    let created = false;
    try {
      try {
        try { await link(temporary, destination); created = true; }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
          await verifyAsset(destination, assetId, signal);
        }
      } finally { await rm(temporary, { force: true }); }
    } catch (error) {
      if (created) {
        try { await rm(destination, { force: true }); }
        catch { throw new Error('PDF 저장에 실패했고 새 원본을 정리하지 못했습니다. pdf 폴더의 권한과 남은 파일을 확인하세요.'); }
      }
      if (error instanceof Error && error.message.includes('보관한 PDF')) throw error;
      throw new Error('PDF 원본을 저장하지 못했습니다. 저장 폴더 권한과 디스크 여유 공간을 확인하세요.');
    }
    const rollback = async () => {
      if (!created) return;
      try { await rm(destination, { force: true }); }
      catch { throw new Error('PDF 가져오기에 실패했고 새 원본 파일을 정리하지 못했습니다. pdf 폴더의 권한과 남은 파일을 확인하세요.'); }
    };
    try {
      signal.throwIfAborted();
      const total = typeof this.executable === 'string' ? await runPdfHelper(this.executable, ['count', destination], signal) : undefined;
      const cache = join(this.directory, '.ocr-v1-' + assetId);
      const large = typeof total === 'number' && Number.isInteger(total) && total > 30 && total <= MAX_PDF_PAGES;
      if (large) {
        for (const item of await readdir(this.directory)) {
          if (!/^\.ocr-v1-[a-f0-9]{64}$/.test(item)) continue;
          const dir = join(this.directory, item);
          if ((await lstat(dir)).mtimeMs < Date.now() - 7*86400000) await rm(dir, { recursive: true, force: true });
        }
        progress?.({ completed: 0, total, preview: [] });
      }
      const raw = large && typeof this.executable === 'string'
        ? await inspectBook(this.executable, destination, cache, total, signal, progress)
        : await runPdfHelper(this.executable, ['inspect', destination], signal);
      signal.throwIfAborted();
      if (!Array.isArray(raw) || !raw.length || raw.length > MAX_PDF_PAGES || raw.some(p => !p || typeof p.text !== 'string' || !['text', 'ocr', 'empty'].includes(p.method))) throw new Error('PDF 추출 결과가 잘못되었습니다.');
      let layout: unknown;
      if (this.structureWorker && raw.some(p => p.method === 'text')) {
        try { layout = await runPdfHelper(this.structureWorker, ['structure', destination], signal, 30_000); }
        catch {
          signal.throwIfAborted();
          console.warn('Tagged PDF analysis unavailable. Using platform text extraction.');
        }
      }
      const result = large && raw.some(p => p.lines) ? scanSource(raw as ScanPage[], layout) : pdfSource(raw as { text: string; method: PdfPage['method'] }[], layout);
      signal.throwIfAborted();
      if (large) await rm(cache, { recursive: true, force: true });
      signal.throwIfAborted();
      return { input: { title, goal: '', source: result.source, pdf: { assetId, pages: result.pages } }, rollback };
    } catch (error) {
      await rollback();
      if (signal.aborted) throw new Error('PDF 작업을 취소했습니다.');
      throw error;
    }
  }
  render(assetId: string, page: number, signal?: AbortSignal): Promise<string> {
    if (!Number.isInteger(page) || page < 1 || page > MAX_PDF_PAGES) return Promise.reject(new Error('PDF 페이지가 잘못되었습니다.'));
    const path = this.path(assetId);
    if (signal?.aborted) return Promise.reject(new Error('PDF 작업을 취소했습니다.'));
    const key = `${assetId}:${page}`;
    if (this.pending >= 3) return Promise.reject(new Error('PDF 페이지를 여는 중입니다. 잠시 뒤 다시 시도하세요.'));
    this.pending++;
    const operation = this.rendering.then(async () => {
      if (signal?.aborted) throw new Error('PDF 작업을 취소했습니다.');
      await verifyAsset(path, assetId, signal);
      const cached = this.cache.get(key);
      if (cached) return cached;
      const image = await runPdfHelper(this.executable, ['render', path, String(page)], signal, 20_000);
      if (typeof image !== 'string' || !image.startsWith('data:image/jpeg;base64,')) throw new Error('PDF 이미지를 읽을 수 없습니다.');
      this.cache.set(key, image);
      while (this.cache.size > 2) this.cache.delete(this.cache.keys().next().value!);
      return image;
    }).finally(() => { this.pending--; });
    this.rendering = operation.then(() => undefined, () => undefined);
    return operation;
  }
}
