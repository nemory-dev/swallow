import { expect, it } from 'vitest';
import { createDocument, validateLibrary } from '../src/learning/document.js';
import { pdfResumePosition, pdfSource, splitPdfSource, validatePdf } from '../src/learning/pdf.js';
import { readingPassages } from '../src/learning/reading.js';
import { applySessionAction, createStudySession, nextStudyLocation, studyPassage } from '../src/learning/session.js';

const page = { method: 'text' as const, text: '기존 추출문' };
const rows = [['용어','뜻','절'], ...Array.from({length: 9}, (_, i) => ['항목'+i, i === 1 ? '' : '설명입니다. '.repeat(5).trim(), '§'+i])];
const blocks = [{ kind:'heading', text:'평가 지표' }, { kind:'table', rows }];
it('표의 행을 한 번씩만 담고 모든 구간에 머리글을 붙이며 저장과 재시작 후에도 같은 원문을 쓴다', () => {
  const {source, pages} = pdfSource([page], [blocks]);
  const doc = createDocument({ title:'평가', goal:'', source, pdf:{pages,assetId:'a'.repeat(64)} });
  expect(doc.units.length).toBeGreaterThan(1);
  expect(doc.units.map(u=>u.text).join('')).toBe(source);
  const session = createStudySession(doc,'a'.repeat(64));
  const data: string[] = [];
  for(const u of doc.units) {
    expect(studyPassage(doc,session)).toBe(u.text);
    expect(readingPassages(u.text)).toEqual([u.text]);
    expect(u.text).toContain('용어\t뜻\t절\n');
    data.push(...u.text.split('용어\t뜻\t절\n')[1]!.trimEnd().split('\n'));
    Object.assign(session,nextStudyLocation(doc,session));
  }
  expect(data).toEqual(rows.slice(1).map(row=>row.join('\t')));
  expect(validateLibrary({version:1,documents:[doc],activeDocumentId:doc.id,selectedModel:null}).documents[0]).toEqual(doc);
});
it('제목을 본문에 붙이고 절이 바뀌면 분리한다. 모호한 표나 지나치게 긴 행은 원문을 유지한다', () => {
  const result=pdfSource([page,page,page], [[{kind:'heading',text:'도입'},{kind:'text',text:'내용입니다.'},{kind:'heading',text:'결론'},{kind:'text',text:'두 번째입니다.'}],
    [{kind:'table',rows:[['A','B'],['a']]}],[{kind:'table',rows:[['A','B'],['가'.repeat(421),'1']]}]]);
  const units=splitPdfSource(result.source,result.pages);
  expect(units.slice(0,2).map(u=>u.text.trim())).toEqual(['도입\n내용입니다.','결론\n두 번째입니다.']);
  expect(units.slice(2).every(u=>u.text.includes(page.text))).toBe(true);
  expect(pdfSource([page],[null])).toEqual(pdfSource([page]));
});

it('같은 쪽에서 읽던 용어가 많은 구간을 고르고, 잘못된 구간 위치는 거부한다', () => {
  const result = pdfSource([page, page], [blocks, blocks]);
  const doc = createDocument({ title: '평가', goal: '', source: result.source, pdf: { pages: result.pages, assetId: 'b'.repeat(64) } });
  expect(pdfResumePosition(doc, 2, '항목7 항목8')).toBe(3);
  expect(pdfResumePosition(doc, 2, '')).toBe(2);
  doc.pdf!.pages[0]!.segments![0]!.end++;
  expect(() => validatePdf(doc.pdf, doc.source)).toThrow();
});

it('글자가 긴 본문은 문장 안의 단어와 유니코드 문자를 보존하고 OCR은 기존 추출을 사용한다', () => {
  const text = '이 문장은 단어를 유지합니다. '.repeat(56) + '🕊'.repeat(230);
  const result = pdfSource([page, { ...page, method: 'ocr' }], [[{ kind: 'text', text }], blocks]);
  const units = splitPdfSource(result.source, result.pages).slice(0, -1);
  expect(units.every(u => u.text.length <= 420 && !/[\uD800-\uDBFF]\n/.test(u.text))).toBe(true);
  expect(units.map(u => u.text).join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
  expect(result.pages[1]!.segments).toBeUndefined();
});

it('목차 이동은 읽기 화면에서만 가능하며 다른 쪽의 표 행이나 답안을 바꾸지 않는다', () => {
  const { source, pages } = pdfSource([page, page], [blocks, blocks]);
  const doc = createDocument({ title: '평가', goal: '', source, pdf: { pages, assetId: 'a'.repeat(64) } });
  const session = createStudySession(doc, 'a'.repeat(64));
  const jump = { type: 'pdf-section' as const, documentId: doc.id, unitId: 'unit-3' };
  expect(applySessionAction(doc, session, jump).unitId).toBe('unit-3');
  expect(() => applySessionAction(doc, { ...session, step: 'check' }, jump)).toThrow();
  expect(() => applySessionAction(doc, session, { ...jump, unitId: 'unit-40' })).toThrow();
  expect(session.unitId).toBe('unit-0');
});
