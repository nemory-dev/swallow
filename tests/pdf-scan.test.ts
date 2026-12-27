import { afterEach, describe, expect, it } from 'vitest';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PdfStore } from '../electron/pdf.js';
import { createDocument } from '../src/learning/document.js';
import { validatePdf } from '../src/learning/pdf.js';
import { scanFigures, scanSource, validScan, type ScanPage } from '../src/learning/pdf-scan.js';
import { conceptBlocks, readingConcepts } from '../src/learning/pdf-concepts.js';

const line = (text: string, y: number, options: { x?: number; w?: number; h?: number } = {}) =>
  ({ text, x: options.x ?? .13, y, w: options.w ?? .74, h: options.h ?? .018, confidence: 1 });
function page(lines: ReturnType<typeof line>[]): ScanPage {
  return { method: lines.length ? 'ocr' : 'empty', text: lines.map(l => l.text).join('\n'), lines };
}
function book(pages: ScanPage[]) {
  const { source, pages: info } = scanSource(pages);
  const pdf = { assetId: 'c'.repeat(64), pages: info };
  validatePdf(pdf, source);
  return createDocument({ title: '스캔 책', goal: '', source, pdf });
}
const cells = (y: number, ...values: string[]) => values.map((text, i) => line(text, y, { x: .15 + i * .22, w: .08 }));

describe('스캔 쪽을 본문과 원본 영역으로 나눈다', () => {
  it('줄을 문단으로 잇고 표·코드·수식은 원본 영역으로 남긴다', () => {
    const doc = book([page([
      line('기울기는 가중치를 바꿀 때 손실이 얼마나 변하는지를 나타내며, 학습은 이 값을', .10),
      line('이용해 가중치를 조금씩 고칩니다.', .125, { w: .4 }),
      line('def gradient(x):', .30, { w: .25 }),
      line('return 2 * x', .325, { x: .18, w: .2 }),
      line('이 함수는 입력을 두 배로 만든 값을 돌려주므로 기울기를 바로 확인할 수 있습니다.', .50),
    ])]);
    const blocks = conceptBlocks(doc, readingConcepts(doc)[0]!, scanFigures(doc));
    expect(blocks.map(b => b.kind)).toEqual(['text', 'figure', 'text']);
    expect(blocks[0]).toMatchObject({ text: '기울기는 가중치를 바꿀 때 손실이 얼마나 변하는지를 나타내며, 학습은 이 값을 이용해 가중치를 조금씩 고칩니다.' });
    const [figure] = scanFigures(doc);
    expect(figure).toMatchObject({ page: 1, scanKind: 'code' });
    expect(figure!.box[1]).toBeLessThanOrEqual(.30);
    expect(figure!.box[1] + figure!.box[3]).toBeGreaterThanOrEqual(.343);
  });
  it('표에서 읽지 못한 칸은 ?로 남겨 뒤의 값이 왼쪽으로 밀리지 않는다', () => {
    const doc = book([page([...cells(.30, '고객', '공포', '현실'), ...cells(.34, '윈터', '-0.57', '0.83'),
      line('카리나', .38, { x: .15, w: .08 }), line('0.65', .38, { x: .59, w: .08 }), ...cells(.42, '지젤', '0.91', '0.49')])]);
    const table = conceptBlocks(doc, readingConcepts(doc)[0]!, scanFigures(doc)).find(b => b.kind === 'table');
    expect(table?.kind === 'table' && table.rows[2]).toEqual(['카리나', '?', '0.65']);
    expect(scanFigures(doc)).toHaveLength(1);
  });
  it.each(["sys.path.append(os.path.join(os.path.dirname(__file__), '..'))", 'def__init._(self, input_size, hidden_size, output_size,'])('긴 코드 줄은 본문 문장이 아니라 원본 영역에 둔다: %s', text => {
    const doc = book([page([line('다음 코드는 클래스가 사용할 경로를 정하고 변수를 준비하는 과정을 보여 줍니다.', .1), line(text, .2, { w: .6 })])]);
    expect(conceptBlocks(doc, readingConcepts(doc)[0]!, scanFigures(doc)).map(b => b.kind)).toEqual(['text', 'figure']);
    expect(scanFigures(doc)[0]!.scanKind).toBe('code');
  });
  it('괄호와 마침표가 있는 영어 참고문헌은 글로 남긴다', () => {
    const doc = book([page([line('Ian Goodfellow, Yoshua Bengio, and Aaron Courville (2016): Deep Learning. MIT Press.', .1)])]);
    expect(scanFigures(doc)).toEqual([]); expect(doc.source).toContain('Goodfellow');
  });
  // Ink rows exist only where the lines are, plus an optional drawing.
  const inked = (lines: ReturnType<typeof line>[], drawing?: [number, number]) => ({ ...page(lines),
    ink: Array.from({ length: 800 }, (_, i) => lines.some(l => i / 800 >= l.y && i / 800 <= l.y + l.h) || (drawing && i / 800 >= drawing[0] && i / 800 <= drawing[1]) ? 60 : 0) });
  const prose = line('본문은 한 줄을 넉넉하게 채우는 평범한 설명 문장으로 이어지고 있습니다.', .1);
  const kinds = (scan: ScanPage) => { const doc = book([scan]); return conceptBlocks(doc, readingConcepts(doc)[0]!, scanFigures(doc)).map(b => b.kind === 'text' ? b.text : b.kind); };
  it('들여 쓴 상자의 짧은 마지막 줄은 앞 문장에 잇는다', () => {
    expect(kinds(inked([prose, line('NOTE_ 상자 안의 글은 본문보다 조금 들여 쓰며 글자도 작습니다. 계산에는', .2, { x: .18, w: .64, h: .015 }),
      line('시간이 많이 걸려야 합니다.', .22, { x: .18, w: .2, h: .015 })])))
      .toEqual([prose.text, 'NOTE_ 상자 안의 글은 본문보다 조금 들여 쓰며 글자도 작습니다. 계산에는 시간이 많이 걸려야 합니다.']);
  });
  it('한 글자만 넘어간 작은 마지막 줄도 앞 문장에 잇는다', () => {
    const first = '대기 시간이 길어질 경우 충분한 지연 시간 후 다시 실행하거나 옵션을 사용하십시';
    expect(kinds(inked([line(first, .2, { h: .017 }), line('오.', .222, { w: .03, h: .013 }), { ...prose, y: .3 }]))).toEqual([first + ' 오.', prose.text]);
  });
  it('짧은 줄 뒤에 이어지는 영어 문단은 본문으로 남긴다', () => {
    const english = [line('References', .1, { w: .12, h: .015 }), line('Deep into rectifiers surpassing human level performance on image classification tasks', .12),
      line('and accelerating deep network training by reducing internal covariate shift again.', .143)];
    const doc = book([page(english)]);
    expect(doc.source).toContain('Deep into rectifiers');
    expect(doc.source).toContain('accelerating deep network training');
  });
  it('그림이 없는 소제목과 목록은 글로 남겨 검색과 목차에 쓴다', () => {
    const doc = book([inked([line('엄청난 돈을 벌어들이다', .09, { x: .36, w: .28, h: .02 }), { ...prose, y: .16 },
      line('• 매개변수가 많은 모델', .25, { x: .18, w: .24, h: .015 }), line('• 훈련 데이터가 적음', .275, { x: .18, w: .2, h: .015 }), { ...prose, y: .34 }])]);
    expect(scanFigures(doc)).toEqual([]);
    expect(doc.pdf!.pages[0]!.segments![0]!.section).toBe('엄청난 돈을 벌어들이다');
    expect(doc.source).toContain('• 매개변수가 많은 모델\n\n• 훈련 데이터가 적음');
  });
  it('숫자로 시작하는 절 제목도 제목으로 읽는다', () => {
    const doc = book([page([line('4.5.1 2층 신경망 클래스 구현하기', .1, { w: .32, h: .02 }), { ...prose, y: .15 }])]);
    expect(doc.pdf!.pages[0]!.segments!.at(-1)!.section).toBe('4.5.1 2층 신경망 클래스 구현하기');
  });
  it('부록 절 제목도 제목으로 읽는다', () => {
    const doc = book([page([line('B.3 WordNet과 단어 네트워크', .1, { w: .32, h: .02 }), { ...prose, y: .15 }])]);
    expect(doc.pdf!.pages[0]!.segments!.at(-1)!.section).toBe('B.3 WordNet과 단어 네트워크');
  });
  it('같은 글자라도 그림이 함께 있으면 원본 영역으로 남긴다', () => {
    expect(kinds(inked([prose, line('검색 광고의 흐름', .22, { x: .36, w: .28, h: .02 }), { ...prose, y: .5 }], [.26, .45]))).toEqual([prose.text, 'figure', prose.text]);
  });
  it('실행 결과의 긴 영어 줄만 본문으로 갈라지지 않고 한 영역에 모인다', () => {
    const out = [line('ch07/generate_better_text.py', .2, { x: .6, w: .27 }), line("you 've seen two families and the women and two other women of students.", .22, { w: .6 }),
      line('damage in the 1950s.', .238, { w: .2 }), line('the appeal was to deny steady increases in the operation of dna and educational', .256, { w: .65 })];
    expect(kinds(inked([prose, ...out, { ...prose, y: .4 }]))).toEqual([prose.text, 'figure', prose.text]);
  });
  it('그림 제목은 그림에 한 번만 표시하고 원문에는 그대로 보존한다', () => {
    const doc = book([page([line('이 문단은 바로 아래 그림을 설명하려고 한 줄을 넉넉하게 채운 문장입니다.', .1),
      line('입력', .3, { x: .3, w: .05 }), line('그림 1-1 데이터의 흐름', .4, { x: .35, w: .25 })])]);
    const blocks = conceptBlocks(doc, readingConcepts(doc)[0]!, scanFigures(doc));
    expect(blocks.map(b => b.kind)).toEqual(['text', 'figure']);
    expect(scanFigures(doc)[0]!.alt).toBe('그림 1-1 데이터의 흐름'); expect(doc.source).toContain('그림 1-1 데이터의 흐름');
  });
  it('글자가 없는 쪽은 버리지 않고 원본 전체를 확인하게 한다', () => {
    const doc = book([page([]), page([line('본문 문장이 충분히 길게 이어져 한 줄을 채우는 평범한 설명 문단입니다.', .1)])]);
    expect(scanFigures(doc)[0]).toMatchObject({ page: 1, scanKind: 'uncertain', box: [0, 0, 1, 1] });
    expect(readingConcepts(doc)[0]!.reference).toBe(true);
  });
  it('글자와 좌표가 어긋난 OCR 결과는 거절한다', () => {
    const good = page([line('본문', .1)]);
    expect(validScan(good)).toBe(true);
    expect(validScan({ ...good, text: '다른 글' })).toBe(false);
    expect(validScan({ ...good, lines: [{ ...good.lines![0]!, y: 4 }] })).toBe(false);
    expect(validScan({ ...good, ink: [1, 2] })).toBe(false);
    expect(validScan({ method: 'ocr', text: '본문' })).toBe(false);
  });
});

const cleanups: string[] = [];
afterEach(async () => { for (const path of cleanups.splice(0)) await rm(path, { recursive: true, force: true }); });

// A stand-in for the native helper: it records every page it is asked to read.
async function fakeHelper(total: number, failures: string[] = []) {
  const root = await mkdtemp(join(tmpdir(), 'swallow-scan-')); cleanups.push(root);
  const log = join(root, 'calls'), script = join(root, 'helper.cjs'), command = join(root, 'helper');
  await writeFile(log, '');
  await writeFile(script, `
    const fs = require('fs'); const [command, , start, end] = process.argv.slice(2);
    if (command === 'count') { process.stdout.write('${total}'); return; }
    fs.appendFileSync(${JSON.stringify(log)}, command + ' ' + start + '-' + end + '\\n');
    if (${JSON.stringify(failures)}.includes(start + '-' + end)) { process.stderr.write('OCR 실패'); process.exitCode = 1; return; }
    const pages = [];
    for (let i = +start; i < +end; i++) {
      const text = (i + 1) + '번째 쪽의 본문은 한 줄을 채울 만큼 길게 이어지는 설명 문장입니다.';
      pages.push({ method: 'ocr', text, lines: [{ text, x: .13, y: .1, w: .74, h: .018, confidence: 1 }] });
    }
    process.stdout.write(JSON.stringify(pages));`);
  await writeFile(command, `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec "${process.execPath}" "${script}" "$@"\n`);
  await chmod(command, 0o700);
  const input = join(root, 'book.pdf'); await writeFile(input, '%PDF-1.7\n' + total);
  return { root, command, input, directory: join(root, 'pdf'), calls: async () => (await readFile(log, 'utf8')).trim().split('\n').filter(Boolean) };
}

describe.skipIf(process.platform === 'win32')('두꺼운 스캔 책 가져오기', () => {
  it('쪽 묶음마다 진행 상황을 알리고 끝나면 임시 결과를 지운다', async () => {
    const helper = await fakeHelper(40), seen: number[] = [];
    const result = await new PdfStore(helper.directory, helper.command).import(helper.input, '책', new AbortController().signal, value => seen.push(value.completed));
    expect(seen).toEqual([0, 12, 24, 36, 40]);
    expect(result.input.pdf!.pages).toHaveLength(40);
    expect(await helper.calls()).toEqual(['batch 0-12', 'batch 12-24', 'batch 24-36', 'batch 36-40']);
    expect(await readdir(helper.directory)).toEqual([result.input.pdf!.assetId + '.pdf']);
  });
  it('취소한 뒤 같은 파일을 다시 고르면 끝낸 쪽부터 이어 하고 원본은 남기지 않는다', async () => {
    const helper = await fakeHelper(40), store = new PdfStore(helper.directory, helper.command), controller = new AbortController();
    await expect(store.import(helper.input, '책', controller.signal, value => { if (value.completed === 24) controller.abort(); })).rejects.toThrow('취소');
    expect((await readdir(helper.directory)).filter(name => name.endsWith('.pdf'))).toEqual([]);
    await store.import(helper.input, '책', new AbortController().signal);
    expect(await helper.calls()).toEqual(['batch 0-12', 'batch 12-24', 'batch 24-36', 'batch 36-40']);
  });
  it('묶음 하나가 실패하면 한 쪽씩 다시 읽는다', async () => {
    const helper = await fakeHelper(31, ['12-24']);
    const result = await new PdfStore(helper.directory, helper.command).import(helper.input, '책', new AbortController().signal);
    expect(result.input.pdf!.pages).toHaveLength(31);
    expect(await helper.calls()).toContain('batch 23-24');
  });
  it('손상된 임시 결과는 그 쪽만 다시 읽는다', async () => {
    const helper = await fakeHelper(31), store = new PdfStore(helper.directory, helper.command), controller = new AbortController();
    await expect(store.import(helper.input, '책', controller.signal, value => { if (value.completed === 24) controller.abort(); })).rejects.toThrow('취소');
    const cache = (await readdir(helper.directory)).find(name => name.startsWith('.ocr-v1-'))!;
    await writeFile(join(helper.directory, cache, '3.json'), '{"method":"ocr"');
    await store.import(helper.input, '책', new AbortController().signal);
    expect((await helper.calls()).slice(2)).toEqual(['batch 3-4', 'batch 24-31']);
  });
  it('저장 폴더를 만들 수 없으면 저장 문제로 안내한다', async () => {
    const helper = await fakeHelper(31), blocked = join(helper.root, 'blocked');
    await writeFile(blocked, 'file');
    await expect(new PdfStore(blocked, helper.command).import(helper.input, '책', new AbortController().signal)).rejects.toThrow('저장하지 못했습니다');
  });
  it('저장 폴더에 쓸 수 없으면 파일 권한이 아니라 저장 문제로 안내한다', async () => {
    const helper = await fakeHelper(31); await mkdir(helper.directory); await chmod(helper.directory, 0o500);
    try { await expect(new PdfStore(helper.directory, helper.command).import(helper.input, '책', new AbortController().signal)).rejects.toThrow('저장하지 못했습니다'); }
    finally { await chmod(helper.directory, 0o700); }
  });
});
