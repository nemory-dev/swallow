import { describe, expect, it } from 'vitest';
import { createDocument } from '../src/learning/document.js';
import { reviewLocator, reviewDisplay, reviewPrompt } from '../src/learning/review.js';
import { createStudyNote, createStudySession, studyQuestion } from '../src/learning/session.js';
import { createTranslator } from '../src/shared/i18n.js';

const title = '빗물 정원의 역할';
const ko = createTranslator('ko'), en = createTranslator('en');
const location = { position: 0, passageIndex: 0 };
const question = studyQuestion({});

describe('복습 질문 표시', () => {
  it('직접 쓴 질문은 기본 문구와 같아도 그대로 두고 예제와 구체적인 질문을 다시 쓰지 않는다', () => {
    const sample = studyQuestion({ sample: 'recall-v1', responseLanguage: 'en' });
    const original = { question: sample, responseLanguage: 'en' };
    const personal = reviewPrompt({ ...original, reviewQuestion: question });
    expect(reviewDisplay({ ...location, prompt: personal }, title, en)).toMatchObject({ question, lang: '' });
    expect(reviewDisplay({ ...location, prompt: reviewPrompt(original) }, title, ko)).toMatchObject({ question: sample, lang: 'en' });
    const specific = question + ' 두 가지 근거는?';
    expect(reviewPrompt({ question: specific })).toEqual({ kind: 'original', text: specific, language: 'ko' });
  });
  it.each(['ko', 'en'] as const)('저장된 %s 기본 질문은 현재 UI 언어로 구간과 부분을 모두 구별한다', responseLanguage => {
    const prompt = reviewPrompt({ question: studyQuestion({ responseLanguage }), responseLanguage });
    for (const topic of [{ section: '본문' }, { section: '식물과 뿌리' }, { page: 3, section: 'PDF 3쪽' }]) {
      for (const t of [ko, en]) {
        const questions = [location, { position: 0, passageIndex: 1 }, { position: 1, passageIndex: 0 }]
          .map(part => reviewDisplay({ ...part, ...topic, prompt }, title, t).question);
        expect(new Set(questions).size).toBe(3);
        expect(questions[0]).toContain(t === ko ? '1구간 1번째 부분' : 'Section 1, part 1');
        expect(questions[0]).toContain(topic.page ? t('pdf.page', { page: 3 }) : topic.section === '본문' ? title : topic.section);
        if (t === en) expect(questions.join('')).not.toMatch(/본문|구간|쪽/);
      }
    }
  });
  it('소제목이 여럿이면 해당 부분의 시작 위치를 따르고, 빈 제목 뒤의 원문과 이후 소제목을 힌트로 쓰지 않는다', () => {
    const text = '비공개 원문 😀'.repeat(36) + '.\n\n';
    const doc = createDocument({ title, source: '#\n' + text + '## 토양\n' + text + '## 뿌리\n' + text, goal: '' });
    const locate = reviewLocator(doc);
    const session = createStudySession(doc, 'a'.repeat(64));
    const notes = [0, 1, 2].map(passageIndex => createStudyNote(doc, { ...session, passageIndex, step: 'note', answer: '지난 답' }));
    expect(notes.map(note => locate(note).section)).toEqual([undefined, '토양', '뿌리']);
    for (const note of notes) {
      expect(JSON.stringify(reviewDisplay(locate(note), title, ko))).not.toMatch(/비공개 원문|지난 답/);
    }
  });
  it.each(['~~~', '```'])('코드 블록 %s 내부의 주석은 소제목이 아니다', fence => {
    const source = ['## 도입', fence + 'python', '# 숨겨야 할 주석', fence, '이 문장은 예시입니다. '.repeat(75)].join('\n');
    const doc = createDocument({ title, source, goal: '' });
    const session = createStudySession(doc, 'a'.repeat(64));
    const note = createStudyNote(doc, { ...session, passageIndex: 1, step: 'note', answer: '지난 답' });
    expect(reviewLocator(doc)(note).section).toBe('도입');
  });
});
