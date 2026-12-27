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

describe('그림 옆으로 흐르는 본문', () => {
  // Body lines run from .12 to .82 with a .034 pitch, as on a real book page. The drawing fills the gaps between lines.
  const at = (text: string, row: number, x = .12, right = .82) => line(text, .1 + row * .034, { x, w: right - x, h: .022 });
  const drawn = (lines: ReturnType<typeof line>[], from: number, to: number) => ({ ...page(lines),
    ink: Array.from({ length: 800 }, (_, i) => lines.some(l => i / 800 >= l.y && i / 800 <= l.y + l.h) || (i / 800 >= from && i / 800 <= to) ? 60 : 0) });
  const blocksOf = (pages: ScanPage[]) => { const doc = book(pages); return { doc, blocks: readingConcepts(doc).flatMap(group => conceptBlocks(doc, group, scanFigures(doc))) }; };
  const intro = [at('배를 움직이려면 여러 조건이 필요합니다. 바람만 세게 분다고 해서 배가', 0),
    at('곧바로 앞으로 나아가지는 않습니다. 흔히 돛의 크기를 먼저 떠올리지만 실', 1)];
  const beside = [at('제로는 돛만으로 항해하지 않습니', 2, .37), line('다.', .1 + 3 * .034, { x: .40, w: .16, h: .022 }),
    at('선장과 선원과 지도가 서로 힘을', 4, .45), at('모아야 먼 바다까지 갈 수 있죠.', 5, .46), at('폭풍이 올 때는 모든 사람이 함께', 6, .46)];
  const labels = [line('선장', .1 + 4 * .034, { x: .18, w: .08, h: .03 }), line('지도', .1 + 6 * .034, { x: .13, w: .08, h: .019 })];
  const next = page([line('움직여야 하죠. 지금까지의 항해가 성공한 것은 이런 준비가 있었기 때문입니다.', .1, { x: .12, w: .7, h: .022 })]);

  it('오른쪽 글을 본문으로 잇고 그림은 글이 없는 쪽만 자른다', () => {
    const { doc, blocks } = blocksOf([drawn([...intro, ...beside, ...labels], .17, .32)]);
    expect(blocks.map(b => b.kind)).toEqual(['text', 'text', 'figure']);
    expect(blocks[0]).toMatchObject({ text: expect.stringMatching(/먼저 떠올리지만 실 ?제로는 돛만으로 항해하지 않습니 ?다\.$/) });
    expect(blocks[1]).toMatchObject({ text: '선장과 선원과 지도가 서로 힘을 모아야 먼 바다까지 갈 수 있죠. 폭풍이 올 때는 모든 사람이 함께' });
    expect(doc.source).not.toMatch(/선장\n|지도\n/);
    const [x, y, w, h] = scanFigures(doc)[0]!.box;
    expect(x).toBe(0); expect(w).toBeGreaterThan(.26); expect(w).toBeLessThan(.47);
    expect(y).toBeLessThan(.18); expect(y + h).toBeGreaterThan(.32);
  });
  it('쪽을 넘어가는 문장은 옆 글의 마지막 줄에 이어지고 그림은 그 뒤에 온다', () => {
    const { blocks } = blocksOf([drawn([...intro, ...beside, ...labels], .17, .32), next]);
    expect(blocks.map(b => b.kind)).toEqual(['text', 'text', 'text', 'figure']);
    expect(blocks[1]).toMatchObject({ text: expect.stringMatching(/모든 사람이 함께$/) });
    expect(blocks[2]).toMatchObject({ text: expect.stringMatching(/^움직여야 하죠/) });
  });
  it('왼쪽 글과 오른쪽 그림도 나누고 아래에서 이어지는 문장을 끊지 않는다', () => {
    const left = [at('이런 이유로 많은 항구에서는 새로 온', 2, .12, .55), at('선원에게 지도 읽는 법부터 가르치', 3, .12, .53), at('고 있습니다. 처음에는 어렵지만 몇', 4, .12, .50)];
    const { doc, blocks } = blocksOf([drawn([...intro, ...left, line('나침반', .1 + 3 * .034, { x: .66, w: .12, h: .025 }),
      at('달만 지나면 누구나 바람의 방향과 별자리를 보고 스스로 길을 찾게 됩니다.', 5)], .17, .26)]);
    expect(blocks.map(b => b.kind)).toEqual(['text', 'figure']);
    expect(blocks[0]).toMatchObject({ text: expect.stringMatching(/어렵지만 몇 달만 지나면/) });
    const [x, , w] = scanFigures(doc)[0]!.box;
    expect(x).toBeGreaterThan(.45); expect(x).toBeLessThan(.66); expect(x + w).toBeCloseTo(1);
  });
  it('왼쪽 글에서 문단이 짧게 끝나도 그림 아래까지 이어서 나눈다', () => {
    const left = [at('이런 이유로 많은 항구에서는 새로 온', 2, .12, .55), at('선원에게 지도 읽는 법부터 가르치', 3, .12, .53), at('고 있습니다.', 4, .12, .20),
      at('오래전 한 항해사는 별의 높이만', 5, .145, .50), at('보고도 배의 위치를 알아냈다고', 6, .12, .50)];
    const { doc, blocks } = blocksOf([drawn([...intro, ...left], .17, .32)]);
    expect(blocks.map(b => b.kind)).toEqual(['text', 'text', 'figure']);
    expect(blocks[1]).toMatchObject({ text: '오래전 한 항해사는 별의 높이만 보고도 배의 위치를 알아냈다고' });
    const [x, y, , h] = scanFigures(doc)[0]!.box;
    expect(y + h).toBeGreaterThan(.32); expect(x).toBeGreaterThan(.45);
  });
  it('이름표가 없는 옆 그림도 잃지 않는다', () => {
    const { blocks } = blocksOf([drawn([...intro, ...beside], .17, .32)]);
    expect(blocks.map(b => b.kind)).toEqual(['text', 'text', 'figure']);
  });
  it('그림이 없으면 옆 글만 남기고 빈 그림을 만들지 않는다', () => {
    const { blocks } = blocksOf([drawn([...intro, ...beside], 0, 0)]);
    expect(blocks.map(b => b.kind)).toEqual(['text', 'text']);
  });
  it('줄 하나가 기울어 높게 읽혀도 옆 글을 끊지 않는다', () => {
    const tilted = beside.map((l, i) => i === 2 ? { ...l, y: l.y - .009, h: .033 } : l);
    const { blocks } = blocksOf([drawn([...intro, ...tilted, ...labels], .17, .32)]);
    expect(blocks.map(b => b.kind)).toEqual(['text', 'text', 'figure']);
    expect(blocks[1]).toMatchObject({ text: expect.stringMatching(/^선장과 선원과/) });
  });
  it('본문 끝에 가까이 붙은 그림 속 단어는 본문에 섞지 않는다', () => {
    const left = [at('이런 이유로 많은 항구에서는 새로 온', 2, .12, .508), at('선원에게 지도 읽는 법부터 가르치', 3, .12, .508), at('고 있으며 처음에는 어렵지만 모두', 4, .12, .508)];
    const { doc, blocks } = blocksOf([drawn([...intro, ...left, line('나침반', .1 + 3 * .034, { x: .529, w: .06, h: .016 })], .17, .26)]);
    expect(blocks.map(b => b.kind)).toEqual(['text', 'figure']);
    expect(doc.source).not.toContain('나침반');
  });
  it('옆 글 아래 목록까지 이어지는 그림은 둘로 자르지 않는다', () => {
    const left = [at('하지만 이 항해 방식은 앞서 본 것과', 2, .12, .5), at('달리 다음에 닿을 항구가 어디일지', 3, .12, .5), at('짐작하도록 가르치죠.', 4, .12, .4)];
    const list = [5.6, 6.6, 7.6].flatMap(row => [line('• 다음 항구는', .1 + row * .034, { x: .14, w: .2, h: .019 }), line('나침반', .1 + row * .034, { x: .66, w: .07, h: .016 })]);
    const { doc, blocks } = blocksOf([drawn([...intro, ...left, ...list, at('목록을 지나 다시 시작하는 본문은 한 줄을 넉넉하게 채우며 이어집니다.', 10)], .17, .39)]);
    expect(blocks.map(b => b.kind)).toEqual(['text', 'figure', 'text']);
    const [x, y, w, h] = scanFigures(doc)[0]!.box;
    expect([x, w]).toEqual([0, 1]); expect(y).toBeLessThan(.18); expect(y + h).toBeGreaterThan(.38);
  });
  it('쪽 맨 위에서 시작해 짧은 줄로 끝나는 옆 글도 본문으로 남긴다', () => {
    const top = page([line('바람이 약한 날에는 노를 저어야 했습니다. 그러니 항해는 늘 많은 사람이 힘을', .8, { x: .12, w: .7, h: .022 })]);
    const column = [at('모으는 일이 됩니다. 오래된 기록', 0, .5), at('에는 노를 젓는 사람의 이름까지', 1, .5), at('적혀 있고 그 순서가 곧 배 안의', 2, .5), at('질서를 보여 주기도 했다고 전해', 3, .5),
      line('졌을 겁니다.', .1 + 4 * .034, { x: .12, w: .15, h: .022 })];
    const { blocks } = blocksOf([top, drawn([...column, line('노', .15, { x: .2, w: .05, h: .02 }), at('새로운 문단은 들여 쓴 자리에서 시작하고 한 줄을 넉넉하게 채우며 이어', 6, .143), at('지고 다음 줄은 다시 바깥 여백에 맞춰 시작하는 평범한 본문입니다.', 7)], .1, .22)]);
    expect(blocks.map(b => b.kind)).toEqual(['text', 'text', 'figure', 'text']);
    expect(blocks[1]).toMatchObject({ text: expect.stringMatching(/^모으는 일이.*전해 ?졌을 겁니다\.$/) });
  });
  it('들여 쓴 새 문단은 앞 쪽 문장에 이어 붙이지 않는다', () => {
    const before = page([line('바람이 약한 날에는 노를 저어야 했습니다. 그러니 항해는 늘 많은 사람이 힘을', .8, { x: .12, w: .7, h: .022 })]);
    const rest = (x: number) => drawn([line('노', .2, { x: .3, w: .05, h: .02 }), at('모으는 일이 되었고 그 기록은 지금도 여러 항구에 남아 전해지고 있으며', 8, x), at('많은 사람이 그 기록을 읽으려고 해마다 먼 항구까지 찾아가곤 합니다.', 9)], .12, .3);
    expect(blocksOf([before, rest(.12)]).blocks.map(b => b.kind)).toEqual(['text', 'text', 'figure']);
    expect(blocksOf([before, rest(.143)]).blocks.map(b => b.kind)).toEqual(['text', 'figure', 'text']);
  });
  it('그림 없이 왼쪽에 놓인 짧은 목록은 한 문단으로 합치지 않는다', () => {
    const list = ['1. 돛을 먼저 올립니다.', '2. 바람의 방향을 살펴봅니다.', '3. 닻을 천천히 거둡니다.', '4. 항구를 조용히 떠납니다.'].map((text, i) => at(text, 2 + i, .145, .4));
    const { blocks } = blocksOf([drawn([intro[0]!, at('곧바로 앞으로 나아가지는 않습니다. 출항하기 전에 다음 순서를 지킵니다.', 1), ...list], 0, 0)]);
    expect(blocks.filter(b => b.kind === 'text').map(b => b.text).slice(-4)).toEqual(list.map(l => l.text));
  });
  it('코드 옆에 줄 맞춘 주석은 본문으로 빼지 않는다', () => {
    const rows = ['처음부터 끝까지 얻기', '처음부터 셋째까지 얻기', '마지막 하나를 빼고 얻기', '마지막 둘을 빼고 얻기'].flatMap((text, i) =>
      [line('>>> a[' + i + ':]', .1 + (2 + i) * .034, { x: .14, w: .15, h: .022 }), at('# ' + text, 2 + i, .4)]);
    const { blocks } = blocksOf([drawn([...intro, ...rows], 0, 0)]);
    expect(blocks[0]).toMatchObject({ kind: 'text', text: expect.not.stringContaining('#') }); expect(blocks.filter(b => b.kind === 'text')).toHaveLength(1);
    expect(blocks.at(-1)!.kind).toBe('table');
  });
  it('본문과 떨어진 그림 속 이름표는 본문으로 옮기지 않는다', () => {
    const inside = [at('입력값을 받는 부분입니다', 6, .58), at('계산을 맡는 부분입니다', 7, .60), at('결과를 내는 부분입니다', 8, .60)];
    const { blocks } = blocksOf([drawn([...intro, ...inside, at('그림을 지나 다시 시작하는 본문은 한 줄을 넉넉하게 채우며 이어집니다.', 13)], .22, .48)]);
    expect(blocks.map(b => b.kind)).toEqual(['text', 'figure', 'text']);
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
