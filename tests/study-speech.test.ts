import { describe, expect, it } from 'vitest';
import { SpeechQueue, type SpeechEngine } from '../electron/speech-queue.js';
import { createDocument } from '../src/learning/document.js';
import { pdfSource } from '../src/learning/pdf.js';
import { readingConcepts } from '../src/learning/pdf-concepts.js';
import { createStudySession, studyPassage, studySpeechText } from '../src/learning/session.js';
import { speechParts } from '../src/learning/speech.js';
import type { SpeechCommand, SpeechState } from '../src/shared/types.js';

const block = (kind: string, text: string) => ({ kind, text });
function pdf(blocks: unknown[]) {
  const { pages, source } = pdfSource(blocks.map(() => ({ method: 'text', text: '기존 내용' })), blocks);
  return createDocument({ title: '예제', goal: '', source, pdf: { assetId: 'b'.repeat(64), pages } });
}

describe('화면에 보이는 만큼 듣기', () => {
  it('개념 읽기에서는 현재 조각이 아니라 개념 전체를 읽는다', () => {
    const doc = pdf([[block('heading', '원리'), block('text', '첫 설명이다.'), { kind: 'table', rows: [['용어', '뜻'], ['A', '값']] },
      block('text', '마지막 해석이다.'), block('heading', '활용'), block('text', '다음 개념이다.')]]);
    const session = createStudySession(doc, 'c'.repeat(64));
    expect(readingConcepts(doc)[0]!.units.length).toBeGreaterThan(1);
    expect(studyPassage(doc, session)).not.toContain('마지막 해석이다.');
    const text = studySpeechText(doc, session);
    for (const part of ['첫 설명이다.', '용어', '마지막 해석이다.']) expect(text).toContain(part);
    expect(text).not.toContain('다음 개념이다.');
  });
  it('원본 그림으로 보여 주는 스캔 영역의 이름표는 읽지 않고, 그림뿐이면 그대로 둔다', () => {
    const doc = pdf([[block('heading', '원리'), block('text', '첫 설명이다.'), { kind: 'table', rows: [['용어', '뜻'], ['A', '값']] }, block('text', '마지막 해석이다.')]]);
    const segments = doc.pdf!.pages[0]!.segments!;
    delete segments[1]!.table;
    segments[1]!.region = { top: .2, bottom: .4, kind: 'figure' };
    const text = studySpeechText(doc, createStudySession(doc, 'c'.repeat(64)));
    expect(text).toContain('첫 설명이다.'); expect(text).toContain('마지막 해석이다.');
    expect(text).not.toContain('용어');
    for (const segment of segments) { delete segment.table; segment.region = { top: .2, bottom: .4, kind: 'figure' }; }
    expect(studySpeechText(doc, createStudySession(doc, 'c'.repeat(64)))).toContain('첫 설명이다.');
  });
  it('개념 구조가 없는 자료는 현재 구간만 읽는다', () => {
    const doc = createDocument({ title: '글', goal: '', source: '한 문장이다.\n\n다음 문장이다.' });
    const session = createStudySession(doc, 'c'.repeat(64));
    expect(studySpeechText(doc, session)).toBe(studyPassage(doc, session));
  });
});

describe('긴 글 나누기', () => {
  it('짧은 글은 그대로 두고, 긴 글은 빠짐없이 문장 끝에서 나눈다', () => {
    expect(speechParts('짧은 글이다.')).toEqual(['짧은 글이다.']);
    const source = '학습 문장은 여기에서 끝난다. '.repeat(300);
    const parts = speechParts(source);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join('')).toBe(source);
    for (const part of parts) { expect(part.length).toBeLessThanOrEqual(1800); expect(part.trim()).toMatch(/끝난다\.$/); }
  });
  it('끊을 곳이 없는 글도 한도를 지키고 이모지를 반으로 자르지 않는다', () => {
    const source = '가' + '😀'.repeat(2000);
    const parts = speechParts(source);
    expect(parts.join('')).toBe(source);
    for (const part of parts) { expect(part.length).toBeLessThanOrEqual(1800); expect(() => encodeURIComponent(part)).not.toThrow(); }
  });
  it('읽을 글자가 없는 조각은 건너뛴다', () => {
    const parts = speechParts('앞 문장이다.' + ' '.repeat(4000) + '뒤 문장이다.');
    expect(parts.every(part => part.trim())).toBe(true);
    expect(parts.join('')).toContain('뒤 문장이다.');
  });
});

class FakeEngine implements SpeechEngine {
  state: SpeechState = { status: 'idle', error: null };
  spoken: string[] = []; commands: SpeechCommand[] = [];
  failAt = -1; hold?: Promise<void>;
  listener: (state: SpeechState) => void = () => {};
  subscribe(listener: (state: SpeechState) => void) { this.listener = listener; return () => {}; }
  publish(status: SpeechState['status'], error: string | null = null) { this.state = { status, error }; this.listener(this.state); }
  async speak(text: string) {
    this.publish('idle'); // Real engines stop the previous request first.
    await this.hold;
    if (this.spoken.length === this.failAt) { this.publish('idle', '재생 실패'); throw new Error('재생 실패'); }
    this.spoken.push(text); this.publish('speaking');
  }
  control(command: SpeechCommand) {
    this.commands.push(command);
    if (command === 'stop') this.publish('idle');
    else if (command === 'pause' && this.state.status === 'speaking') this.publish('paused');
    else if (command === 'resume' && this.state.status === 'paused') this.publish('speaking');
  }
}
const long = '학습 문장은 여기에서 끝난다. '.repeat(150);
const settle = () => new Promise(resolve => setTimeout(resolve));
function player() {
  const engine = new FakeEngine(), queue = new SpeechQueue(engine), states: SpeechState[] = [];
  queue.subscribe(state => states.push(state));
  return { engine, queue, states };
}

describe('긴 글 이어 읽기', () => {
  it('조각 사이에 멈춤 상태를 알리지 않고 끝까지 읽는다', async () => {
    const { engine, queue, states } = player();
    await queue.speak(long, 'Yuna', 1);
    states.length = 0;
    engine.publish('idle'); await settle();
    expect(engine.spoken.join('')).toBe(long);
    expect(states.some(state => state.status === 'idle')).toBe(false);
    engine.publish('idle'); await settle();
    expect(queue.state).toEqual({ status: 'idle', error: null });
    expect(engine.spoken).toHaveLength(2);
  });
  it('중지하면 다음 조각을 시작하지 않는다', async () => {
    const { engine, queue } = player();
    await queue.speak(long, 'Yuna', 1);
    queue.control('stop'); await settle();
    expect(engine.spoken).toHaveLength(1); expect(queue.state.status).toBe('idle');
  });
  it('조각이 바뀌는 사이에 누른 일시정지를 다음 조각에 적용한다', async () => {
    const { engine, queue } = player();
    await queue.speak(long, 'Yuna', 1);
    let release = () => {}; engine.hold = new Promise(resolve => { release = resolve; });
    engine.publish('idle');
    queue.control('pause'); expect(queue.state.status).toBe('paused');
    release(); await settle();
    expect(engine.state.status).toBe('paused'); expect(queue.state.status).toBe('paused');
    queue.control('resume'); expect(queue.state.status).toBe('speaking');
  });
  it('조각이 바뀌는 사이에 중지하면 뒤늦게 시작하지 않는다', async () => {
    const { engine, queue } = player();
    await queue.speak(long, 'Yuna', 1);
    engine.publish('idle'); queue.control('stop'); await settle();
    expect(queue.state.status).toBe('idle'); expect(engine.commands.at(-1)).toBe('stop');
  });
  it('첫 조각의 실패는 호출한 쪽에, 다음 조각의 실패는 상태로 알린다', async () => {
    const first = player(); first.engine.failAt = 0;
    await expect(first.queue.speak(long, 'Yuna', 1)).rejects.toThrow('재생 실패');
    const next = player(); next.engine.failAt = 1;
    await next.queue.speak(long, 'Yuna', 1);
    next.engine.publish('idle'); await settle();
    expect(next.queue.state).toEqual({ status: 'idle', error: '재생 실패' });
  });
});
