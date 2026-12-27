import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import electronPath from 'electron';
import { LibraryStore } from '../dist-electron/electron/library.js';
import { studyPassage } from '../dist-electron/src/learning/session.js';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const packagedApp = process.argv[2];
const modulePath = process.env.SWALLOW_PLAYWRIGHT_MODULE;
let electron;
try { ({ _electron: electron } = await import(modulePath ? pathToFileURL(modulePath).href : 'playwright')); }
catch { throw new Error('UI 검증은 선택 도구 Playwright가 필요합니다. SWALLOW_PLAYWRIGHT_MODULE에 설치된 playwright/index.mjs 절대 경로를 지정하세요. 먼저 npm run build로 앱을 빌드하세요.'); }
const data = await mkdtemp(join(tmpdir(), 'swallow-study-ui-'));
const artifacts = join(projectRoot, 'artifacts');
await mkdir(artifacts, { recursive: true });
const errors = [];
const screenshot = (page, name) => page.screenshot({ path: join(artifacts, `guided-study-${name}.png`), fullPage: true });
const draft = '작업 기억의 용량에는 한계가 있으므로 작은 단위로 나누어 이해합니다.\n이 답변은 앱을 다시 열어도 남아 있어야 합니다.';
let documentId, originalSource, savedLocation, syntheticQuote;
let speechResult = '음성이 설치되지 않아 듣기 검증 생략';

async function launch() {
  const env = { ...process.env, SWALLOW_DATA_DIR: data };
  delete env.SWALLOW_DEV_URL;
  const app = await electron.launch({ executablePath: packagedApp ? join(packagedApp, 'Contents/MacOS/Swallow') : electronPath, args: packagedApp ? [] : ['.'], cwd: projectRoot, env, timeout: 30000 });
  let page;
  try {
    page = await app.firstWindow();
    await page.setViewportSize({ width: 1440, height: 1000 });
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(15000);
    await page.waitForFunction(() => !!window.swallow);
    await page.evaluate(() => window.swallow.setLanguagePreferences({ uiLocale: 'ko', responseLanguage: 'ko' }));
    await page.getByRole('combobox', { name: '읽기 설정', exact: true }).waitFor();
    const state = await page.evaluate(() => window.swallow.getState());
    assert.equal('session' in state, false, '구독 계정 state를 노출하지 않습니다.');
    assert.deepEqual(state.models, [], '테스트 전용 저장소에는 AI 서버나 계정을 연결하지 않습니다.');
    assert.equal(await page.evaluate(() => ['signIn', 'connectGemini', 'openUsage'].some(key => key in window.swallow)), false);
    return { app, page };
  } catch (error) { await app.close(); throw error; }
}
async function usingApp(operation) {
  const { app, page } = await launch();
  try { await operation(page, app); }
  catch (error) {
    await screenshot(page, 'failure').catch(() => undefined);
    console.error('실패 시 임시 저장소: ' + data);
    throw error;
  } finally { await app.close(); }
  assert.deepEqual(errors, [], 'renderer pageerror가 없어야 합니다.');
}
const workspace = page => page.evaluate(id => window.swallow.getStudyWorkspace(id), documentId);
async function withoutWrites(page, operation) {
  // A second connection sees even a write followed by a compensating transaction.
  const db = new DatabaseSync(join(data, 'library.sqlite'), { readOnly: true });
  const version = () => db.prepare('PRAGMA data_version').get().data_version;
  const drafts = () => page.evaluate(() => [localStorage.getItem('swallow.study-drafts.v1'), localStorage.getItem('swallow.recall-drafts.v1')]);
  try {
    const before = version(), initialDrafts = await drafts();
    await operation();
    assert.deepEqual(await drafts(), initialDrafts);
    assert.equal(version(), before, '읽기 방식 전환과 지금 떠올리기는 SQLite를 변경하지 않습니다.');
  } finally { db.close(); }
}

async function practice(page, trigger, index, detail = false) {
  const reader = page.locator('.reading-pane, .study-pane');
  const offset = await reader.evaluate(el => el.scrollTop);
  await withoutWrites(page, async () => {
    await trigger.click();
    const view = page.locator('.practice');
    await view.getByText('나의 질문 ' + index, { exact: true }).waitFor();
    assert.doesNotMatch(await view.innerText(), /숨은 답변/);
    assert.equal(await page.locator('dialog[open]').count(), detail ? 1 : 0);
    assert.equal(await page.locator('.note-contents:visible, .study-answer:visible').count(), 0);
    if (!detail) assert.equal(await page.locator('.study-source:visible, .source-text:visible').count(), 0);
    if (index === 1 && !detail) await screenshot(page, page.viewportSize().width < 1200 ? 'practice-small' : 'practice-wide');
    await view.locator('details > summary').click();
    await view.getByRole('button', { name: '지난 답변과 원문 보기' }).click();
    assert.ok((await view.innerText()).includes('숨은 답변 ' + index));
    assert.equal(await view.locator('.note-schedule, textarea').count(), 0);
    if (detail) await page.keyboard.press('Escape');
    else await view.getByRole('button', { name: '목록으로' }).click();
    await view.waitFor({ state: 'hidden' });
    await page.waitForFunction(el => el === document.activeElement, await trigger.elementHandle());
    assert.equal(await reader.evaluate(el => el.scrollTop), offset);
  });
}
const location = session => `${session.unitId}:${session.passageIndex}`;
async function expandDetails(details) {
  const summary = details.locator(':scope > summary');
  await summary.focus();
  if (await details.getAttribute('open') === null) await summary.press('Enter');
  assert.notEqual(await details.getAttribute('open'), null);
}

await usingApp(async page => {
  await page.getByRole('heading', { name: '한 문단부터 가볍게 읽어 보세요.', exact: true }).waitFor();
  await screenshot(page, 'welcome');
  await page.getByRole('button', { name: '예제 읽어보기', exact: true }).click();
  await page.locator('.study-original').waitFor();
  assert.deepEqual(await page.locator('.study-source').evaluate(el => {
    const style = getComputedStyle(el);
    return [style.fontSize, style.lineHeight];
  }), ['15px', '24.75px']);
  await page.getByRole('button', { name: 'AI 설명 받기', exact: true }).click();
  await page.getByRole('button', { name: '계속 공부하기', exact: true }).click();
  await page.getByRole('button', { name: '내 말로 답하기', exact: true }).click();
  assert.match(await page.locator('.study-question').innerText(), /책을 덮고/);
  await page.locator('.study-answer').fill('설명하기 어려운 부분을 찾는다.');
  await page.getByRole('button', { name: '요점노트에 저장하고 마치기', exact: true }).click();
  await page.locator('.study-complete').waitFor();
  assert.equal(await page.locator('.document-progress').innerText(), '요점노트 1개');
  await page.locator('.study-complete').getByRole('button', { name: '복습일 정하기', exact: true }).click();
  await page.locator('.study-complete').getByRole('button', { name: '내일', exact: true }).click();
  await page.locator('.study-complete .note-schedule').getByText(/다음 복습/).waitFor();
  await screenshot(page, 'scheduled');
  await page.setViewportSize({ width: 1000, height: 680 });
  await page.evaluate(() => window.swallow.setLanguagePreferences({ uiLocale: 'en', responseLanguage: 'ko' }));
  await page.getByRole('button', { name: 'Open study note', exact: true }).waitFor();
  assert.ok(await page.locator('.study-pane').evaluate(el => el.scrollWidth <= el.clientWidth));
  await screenshot(page, 'scheduled-en-narrow');
  await page.evaluate(() => window.swallow.setLanguagePreferences({ uiLocale: 'ko', responseLanguage: 'ko' }));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: '요점노트 열기', exact: true }).click();
  assert.match(await page.locator('.study-note-dialog').innerText(), /설명하기 어려운 부분/);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.swallow.addDocument({ title: '작업 기억', goal: '', source: '작업 기억은 작은 단위로 나누어 이해합니다. '.repeat(30) }));
  await page.locator('.study-original').waitFor();
  await page.locator('.account-toggle').click();
  const closeConnection = page.getByRole('button', { name: '연결 패널 닫기', exact: true });
  await closeConnection.waitFor();
  await closeConnection.click();
  await page.getByRole('button', { name: '내 말로 답하기', exact: true }).waitFor();
  const state = await page.evaluate(() => window.swallow.getState());
  documentId = state.library.activeDocumentId;
  const doc = state.library.documents.find(item => item.id === documentId);
  assert.ok(doc); originalSource = doc.source;
  const first = await workspace(page); assert.equal(first.session.step, 'explain');
  assert.equal(first.session.passageIndex, 0); assert.equal(first.notes.length, 0);
  await expandDetails(page.locator('.study-original'));
  assert.ok((await page.locator('.study-source').innerText()).trim());
  const listening = page.locator('.study-pane .study-position .listening');
  const voices = await page.evaluate(() => window.swallow.getSpeechVoices());
  // Listening must stay reachable when a narrow window closes the side panel.
  for (const width of [1100, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    if (!voices.length) { await listening.getByRole('button', { name: '음성 없음', exact: true }).waitFor(); continue; }
    const listen = listening.getByRole('button', { name: '원문 듣기', exact: true });
    await listen.waitFor();
    assert.ok(await listen.isEnabled());
    const [button, position] = [await listen.boundingBox(), await page.locator('.study-pane .study-location').boundingBox()];
    assert.ok(Math.abs(button.y + button.height / 2 - position.y - position.height / 2) < 8, '듣기 버튼은 읽는 위치와 같은 줄에 있습니다.');
  }
  await expandDetails(page.locator('.study-listening'));
  assert.equal(await page.locator('.study-listening').getByRole('combobox').count(), 2);
  assert.equal(await page.locator('.auxiliary-pane').getByRole('button', { name: '원문 듣기', exact: true }).count(), 0);
  if (voices.length) {
    const sourceTop = () => page.locator('.study-original').evaluate(el => el.getBoundingClientRect().top);
    const before = await sourceTop();
    await listening.getByRole('button', { name: '원문 듣기', exact: true }).click();
    await page.waitForFunction(async () => { const state = await window.swallow.getSpeechState(); return state.status === 'speaking' || !!state.error; });
    const spoken = await page.evaluate(() => window.swallow.getSpeechState());
    if (spoken.status === 'speaking') {
      await listening.getByRole('button', { name: '일시정지', exact: true }).waitFor();
      assert.ok(Math.abs(await sourceTop() - before) < 1, '재생을 시작해도 본문이 움직이지 않습니다.');
      await listening.getByRole('button', { name: '일시정지', exact: true }).click();
      await listening.getByRole('button', { name: '이어서 듣기', exact: true }).click();
      await listening.getByRole('button', { name: '일시정지', exact: true }).waitFor();
      await listening.getByRole('button', { name: '듣기 중지', exact: true }).click();
      await listening.getByRole('button', { name: '원문 듣기', exact: true }).waitFor();
      assert.equal((await page.evaluate(() => window.swallow.getSpeechState())).status, 'idle');
      // Moving to the answer step ends playback and leaves no listening controls.
      await listening.getByRole('button', { name: '원문 듣기', exact: true }).click();
      await listening.getByRole('button', { name: '일시정지', exact: true }).waitFor();
      await page.getByRole('button', { name: '내 말로 답하기', exact: true }).click();
      await page.getByRole('textbox', { name: '내 답변', exact: true }).waitFor();
      await page.waitForFunction(async () => (await window.swallow.getSpeechState()).status === 'idle');
      assert.equal(await page.locator('.listening, .study-listening').count(), 0);
      await page.getByRole('button', { name: '읽기로 돌아가기', exact: true }).click();
      await listening.getByRole('button', { name: '원문 듣기', exact: true }).waitFor();
      speechResult = '본문에서 원문 듣기·일시정지·이어서 듣기·중지, 답하기 이동 시 자동 중지 통과';
    } else {
      speechResult = '설치된 음성의 오디오 출력 불가로 재생 검증 생략: ' + spoken.error;
      await page.evaluate(() => window.swallow.controlSpeech('stop'));
    }
  }
  await screenshot(page, 'explain');
  await page.getByRole('button', { name: '내 말로 답하기', exact: true }).click();
  await page.getByRole('textbox', { name: '내 답변', exact: true }).fill(draft);
  assert.equal((await workspace(page)).session.answer, '', 'DB 저장 전 초안은 별도로 유지합니다.');
  const drafts = await page.evaluate(() => JSON.parse(localStorage.getItem('swallow.study-drafts.v1') ?? '{}'));
  assert.ok(Object.values(drafts).includes(draft));
  await screenshot(page, 'draft');
});

await usingApp(async page => {
  await page.getByRole('button', { name: /^(이어서 읽기|답변 이어쓰기|노트 확인하기)$/ }).click();
  const input = page.getByRole('textbox', { name: '내 답변', exact: true });
  await input.waitFor(); assert.equal(await input.inputValue(), draft);
  const date = await page.evaluate(async () => (await window.swallow.getState()).dueReviews[0].reviewAt);
  await page.clock.setFixedTime(new Date(Date.parse(date) - 1500));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  assert.equal(await page.locator('.review-button').isDisabled(), true);
  await page.clock.setFixedTime(new Date(Date.parse(date) + 1000));
  await page.waitForSelector('.review-button:enabled', { timeout: 5000 });
  await page.getByRole('button', { name: '자료 목록 접기' }).click();
  await page.getByRole('button', { name: '자료 목록 펼치기' }).click();
  await page.getByRole('button', { name: '미분류', exact: true }).click();
  await page.locator('.review-button').click();
  const review = page.locator('.study-review');
  await review.getByText(/책을 덮고 설명해 보면/).waitFor();
  assert.doesNotMatch(await review.innerText(), /설명하기 어려운 부분/);
  await review.getByRole('button', { name: '지난 답변과 원문 보기' }).click();
  assert.match(await review.innerText(), /설명하기 어려운 부분/);
  await review.getByRole('button', { name: '복습 마치기' }).click();
  await review.getByText('복습을 마쳤어요.').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await input.inputValue(), draft);
  assert.equal(await page.locator('.review-button').isDisabled(), true);
  await page.getByRole('button', { name: '전체 자료', exact: true }).click();
  await page.locator('.study-stuck > summary').click();
  await page.getByRole('button', { name: '원문 다시 읽기', exact: true }).click();
  await page.getByRole('heading', { name: '아는 부분에서 다시 시작해요.', exact: true }).waitFor();
  const relearning = await workspace(page);
  assert.equal(relearning.session.step, 'explain'); assert.equal(relearning.notes.length, 0);
  assert.equal(relearning.session.relearning[0].answer, draft);
  assert.equal(relearning.session.unknown, true);
  await page.getByRole('button', { name: '내 말로 답하기', exact: true }).click();
  assert.equal(await input.inputValue(), draft);
  assert.equal((await workspace(page)).session.step, 'check');
  await page.locator('.term-lookup > summary').click();
  await page.getByRole('textbox', { name: '모르는 용어', exact: true }).fill('작업 기억');
  await page.getByRole('button', { name: '내 자료에서 찾기', exact: true }).click();
  await page.locator('.term-results article').first().waitFor();
  await page.getByRole('button', { name: '이 원문을 요점노트에 추가', exact: true }).first().click();
  await page.getByText('현재 구간의 요점노트에 추가했습니다. 노트 저장을 눌러 마무리하세요.', { exact: true }).waitFor();
  const withTerm = await workspace(page);
  assert.equal(withTerm.session.terms.length, 1); assert.equal(withTerm.session.terms[0].kind, 'source');
  assert.equal(withTerm.session.terms[0].reference.documentId, documentId);
  await screenshot(page, 'term-search');
  await page.locator('.study-more > summary').click();
  await page.getByRole('button', { name: '요점노트 미리보기', exact: true }).click();
  await page.getByRole('button', { name: '요점노트 저장', exact: true }).click();
  await page.getByRole('heading', { name: '한 부분을 공부하고 노트로 남겼어요.', exact: true }).waitFor();
  const saved = await workspace(page); assert.equal(saved.notes.length, 1); assert.equal(saved.session.step, 'done');
  assert.equal(saved.notes[0].userAnswer, draft); assert.equal(saved.notes[0].terms.length, 1); assert.equal(saved.notes[0].summaryOrigin, 'source');
  await expandDetails(page.locator('.study-notes'));
  await expandDetails(page.locator('.saved-note').first());
  const note = page.locator('.saved-note .note-contents').first();
  assert.match(await note.innerText(), /AI 없이 원문 발췌로 저장/);
  assert.match(await note.innerText(), /작업 기억/);
  await screenshot(page, 'saved-note');
  const previous = location(saved.session);
  await page.getByRole('button', { name: '한 부분 더', exact: true }).click();
  await page.getByRole('button', { name: '내 말로 답하기', exact: true }).waitFor();
  const next = await workspace(page); savedLocation = location(next.session);
  assert.notEqual(savedLocation, previous); assert.equal(next.session.step, 'explain'); assert.equal(next.session.answer, ''); assert.deepEqual(next.session.terms, []);
});

// 종료한 앱의 로컬 저장소에 검증된 응답 모양만 주입한다. AI 요청이나 계정 연결은 하지 않는다.
const seeded = new LibraryStore(join(data, 'library.json'));
try {
  await seeded.load();
  await seeded.updateStudySession(documentId, (session, document) => {
    assert.equal(location(session), savedLocation);
    const passage = studyPassage(document, session);
    syntheticQuote = passage.slice(0, 80).trim();
    assert.ok(syntheticQuote);
    return { ...session, guideModel: 'ui-synthetic-model', guideStyle: 'brief', guide: {
      overview: '테스트 설명: 작은 단위의 핵심을 자신의 말로 확인합니다.',
      keyPoints: [{ title: '직접 떠올리기', explanation: '익숙함과 실제 이해를 구분하는 연습입니다.', quote: syntheticQuote }],
      question: '테스트 질문: 이 작은 구간의 핵심은 무엇인가요?',
    } };
  });
} finally { seeded.close(); }

await usingApp(async page => {
  await page.getByRole('button', { name: /^(이어서 읽기|답변 이어쓰기|노트 확인하기)$/ }).click();
  await page.locator('.explanation-toggle').click();
  await page.locator('.study-explanation').waitFor();
  assert.equal(location((await workspace(page)).session), savedLocation);
  assert.match(await page.locator('.study-explanation').innerText(), /테스트 설명: 작은 단위의 핵심/);
  if ((await page.evaluate(() => window.swallow.getSpeechVoices())).length) {
    const explanation = page.locator('.study-explanation .listening'), source = page.locator('.study-mode-content > .study-position .listening');
    await explanation.getByRole('button', { name: '설명 듣기', exact: true }).click();
    await page.waitForFunction(async () => { const state = await window.swallow.getSpeechState(); return state.status === 'speaking' || !!state.error; });
    if ((await page.evaluate(() => window.swallow.getSpeechState())).status === 'speaking') {
      // Only the text being read shows playback controls, and the other one can take over.
      await explanation.getByRole('button', { name: '일시정지', exact: true }).waitFor();
      await source.getByRole('button', { name: '원문 듣기', exact: true }).click();
      await source.getByRole('button', { name: '일시정지', exact: true }).waitFor();
      await explanation.getByRole('button', { name: '설명 듣기', exact: true }).waitFor();
    }
    await page.evaluate(() => window.swallow.controlSpeech('stop'));
    await source.getByRole('button', { name: '원문 듣기', exact: true }).waitFor();
  }
  assert.ok((await page.locator('.study-explanation blockquote').innerText()).includes(syntheticQuote));
  await screenshot(page, 'resumed-explanation');
  await page.getByRole('button', { name: '내 말로 답하기', exact: true }).click();
  assert.equal(await page.locator('.study-question').innerText(), '테스트 질문: 이 작은 구간의 핵심은 무엇인가요?');
  await page.getByRole('textbox', { name: '내 답변', exact: true }).fill('테스트 답변: 설명을 이해한 뒤 직접 떠올려 확인합니다.');
  await page.locator('.study-more > summary').click();
  await page.getByRole('button', { name: '요점노트 미리보기', exact: true }).click();
  await page.getByRole('button', { name: '요점노트 저장', exact: true }).click();
  await page.getByRole('heading', { name: '한 부분을 공부하고 노트로 남겼어요.', exact: true }).waitFor();
  const saved = await workspace(page); assert.equal(saved.notes.length, 2);
  const aiNote = saved.notes.find(note => note.summaryOrigin === 'ai');
  assert.ok(aiNote); assert.equal(aiNote.guideModel, 'ui-synthetic-model'); assert.deepEqual(aiNote.evidenceQuotes, [syntheticQuote]);
  await expandDetails(page.locator('.study-notes'));
  const savedNote = page.locator('.saved-note').filter({ hasText: '테스트 답변: 설명을 이해한 뒤 직접 떠올려 확인합니다.' });
  assert.equal(await savedNote.locator('.review-question').innerText(), aiNote.question);
  assert.doesNotMatch(await savedNote.innerText(), /테스트 설명|테스트 답변/);
  await expandDetails(savedNote);
  assert.match(await savedNote.innerText(), /설명 생성 모델 · ui-synthetic-model/);
  assert.match(await savedNote.innerText(), /테스트 질문: 이 작은 구간의 핵심은 무엇인가요/);
  await savedNote.getByText('AI 설명의 원문 근거', { exact: true }).click();
  assert.ok((await savedNote.innerText()).includes(syntheticQuote));
  await screenshot(page, 'ai-note');
});

let offlineDocumentId, offlinePosition;
const offlineWorkspace = page => page.evaluate(id => window.swallow.getStudyWorkspace(id), offlineDocumentId);
await usingApp(async page => {
  const freeReading = page.getByRole('button', { name: '길게 읽기', exact: true });
  const guidedStudy = page.getByRole('button', { name: '한 부분씩 읽기', exact: true });
  const styledAsButton = button => button.evaluate(element => {
    const style = getComputedStyle(element);
    return style.borderTopStyle === 'solid' && style.backgroundColor !== 'rgba(0, 0, 0, 0)' && element.getBoundingClientRect().height >= 38;
  });
  assert.equal(await styledAsButton(freeReading), true);
  await freeReading.click();
  assert.equal(await styledAsButton(guidedStudy), true);
  await guidedStudy.click();
  await freeReading.waitFor();
  const firstSentence = '첫 구간의 본문을 이어서 설명하는 내용입니다 '.repeat(14).trimEnd() + '. ';
  const lastSentence = '마지막 구간까지 이어지는 문장입니다 ' + '다음 화면에서만 읽을 내용입니다 '.repeat(6).trimEnd() + '.';
  await page.evaluate(source => window.swallow.addDocument({ title: '원문만 읽기', source, goal: '' }), firstSentence + lastSentence);
  offlineDocumentId = (await page.evaluate(() => window.swallow.getState())).library.activeDocumentId;
  await page.locator('.study-original').waitFor();
  const nextPassage = page.getByRole('button', { name: '다음 부분 읽기 →', exact: true });
  const nextFromSource = page.locator('.study-turn').getByRole('button', { name: '다음 부분 읽기 →', exact: true });
  await nextFromSource.waitFor({ timeout: 3000 });
  assert.equal(await nextPassage.count(), 1);
  await expandDetails(page.locator('.study-original'));
  assert.equal(await page.locator('.study-source').textContent(), firstSentence);
  const before = await offlineWorkspace(page);
  const previousPassage = page.locator('.study-turn').getByRole('button', { name: '← 이전 구간', exact: true });
  const lastPassage = page.getByText('마지막 구간이에요', { exact: true });
  assert.equal(await previousPassage.count(), 0);
  assert.equal(await lastPassage.count(), 0);
  await nextFromSource.click();
  await lastPassage.waitFor();
  assert.equal(await nextPassage.count(), 0);
  assert.equal(await page.locator('.study-source').textContent(), lastSentence);
  const after = await offlineWorkspace(page);
  offlinePosition = location(after.session);
  assert.notEqual(offlinePosition, location(before.session));
  assert.equal(after.session.step, 'explain');
  assert.equal(after.session.answer, '');
  assert.deepEqual(after.notes, []);
  await previousPassage.click();
  await previousPassage.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.study-source').textContent(), firstSentence);
  assert.equal(await lastPassage.count(), 0);
  const returned = await offlineWorkspace(page);
  assert.equal(location(returned.session), location(before.session));
  assert.equal(returned.session.step, 'explain');
  assert.equal(returned.session.answer, '');
  assert.deepEqual(returned.notes, []);
});
await usingApp(async page => {
  await page.getByRole('button', { name: /^(이어서 읽기|답변 이어쓰기|노트 확인하기)$/ }).click();
  await page.getByRole('button', { name: '내 말로 답하기', exact: true }).waitFor();
  assert.notEqual(location((await offlineWorkspace(page)).session), offlinePosition);
  await page.locator('.study-turn').getByRole('button', { name: '다음 부분 읽기 →', exact: true }).click();
  await page.getByText('마지막 구간이에요', { exact: true }).waitFor();
  assert.equal(location((await offlineWorkspace(page)).session), offlinePosition);
  await page.getByRole('button', { name: '여기까지 읽기' }).click();
  await page.getByText('마지막 부분까지 읽었어요.').waitFor();
  await page.getByRole('button', { name: '다른 자료 열기' }).click();
  const add = page.getByRole('dialog', { name: '학습 자료 추가', exact: true });
  const input = add.locator('.source-input'), submit = add.locator('.dialog-footer .primary-button'), file = add.getByRole('button', { name: '파일 선택', exact: true });
  await add.waitFor();
  assert.ok(await input.evaluate(el => el === document.activeElement));
  assert.equal(await submit.isDisabled(), true);
  assert.equal(await add.getByLabel(/^제목/).isVisible(), false);
  // A lone link is fetched on request; any other text is the source itself.
  await input.fill(' https://example.com/learn ');
  assert.equal(await submit.innerText(), '본문 가져오기');
  assert.equal(await file.isDisabled(), true);
  await input.fill('https://example.com/learn 를 읽고 정리한 글');
  assert.equal(await submit.innerText(), '추가하고 공부하기');
  await input.fill('');
  assert.equal(await file.isEnabled(), true);
  await page.keyboard.press('Escape');
  await add.waitFor({ state: 'hidden' });
  assert.deepEqual((await offlineWorkspace(page)).notes, []);
});

await usingApp(async page => {
  await page.getByRole('button', { name: '마지막 부분 보기' }).click();
  await page.locator('.study-original').waitFor();
  assert.equal(location((await offlineWorkspace(page)).session), offlinePosition);
  await page.evaluate(() => window.swallow.addDocument({
    title: '빗물 정원의 역할', goal: '', source: '흙과 식물이 빗물을 잠시 붙잡아 둡니다. '.repeat(100),
  }));
  await page.getByRole('heading', { name: '빗물 정원의 역할' }).waitFor();
  await page.setViewportSize({ width: 1000, height: 680 });
  const settings = page.locator('.reader-settings select');
  for (const [mode, size, height] of [['large', '17px', '30.6px'], ['compact', '14px', '21px']]) {
    await settings.selectOption(mode);
    assert.deepEqual(await page.locator('.study-source').evaluate(el => {
      const style = getComputedStyle(el);
      return [style.fontSize, style.lineHeight];
    }), [size, height]);
  }
  for (let i = 1; i <= 2; i++) {
    await page.getByRole('button', { name: '내 말로 답하기', exact: true }).click();
    const input = page.locator('.study-answer');
    await input.waitFor();
    await page.waitForFunction(() => document.activeElement === document.querySelector('.study-answer'));
    await input.fill('숨은 답변 ' + i);
    if (i === 1) {
      await page.getByRole('button', { name: '읽기로 돌아가기' }).click();
      await page.locator('.study-original').waitFor();
      await page.getByRole('button', { name: '답변 이어쓰기', exact: true }).click();
      assert.equal(await input.inputValue(), '숨은 답변 1');
    }
    const save = page.getByRole('button', { name: '요점노트에 저장하고 다음으로' });
    const box = await save.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= 680, JSON.stringify(box));
    if (i === 1) await screenshot(page, 'small-answer');
    await input.press('Meta+Enter');
    const receipt = page.locator('.study-receipt');
    await receipt.getByRole('button', { name: '요점노트 열기' }).click();
    const editor = page.locator('.review-editor');
    await expandDetails(editor);
    await editor.locator('textarea').fill('나의 질문 ' + i);
    await editor.getByRole('button', { name: '질문 저장' }).click();
    await editor.getByRole('status').waitFor();
    await practice(page, page.locator('.study-note-dialog .practice-button'), i, true);
    assert.equal(await editor.locator('textarea').inputValue(), '나의 질문 ' + i);
    await page.keyboard.press('Escape');
    await receipt.getByRole('button', { name: '복습일 정하기' }).click();
    await receipt.getByRole('button', { name: '내일' }).click();
    await receipt.getByText(/다음 복습/).waitFor();
    await page.getByRole('button', { name: '보조 패널', exact: true }).click();
    await expandDetails(page.locator('.study-notes'));
    const newest = page.locator('.saved-row').first();
    assert.equal(await newest.locator('.review-question').innerText(), '나의 질문 ' + i);
    await practice(page, newest.locator('.practice-button'), i);
    assert.equal(await newest.locator('.saved-note').getAttribute('open'), null);
    await page.keyboard.press('Escape');
    await page.locator('.auxiliary-pane').waitFor({ state: 'hidden' });
  }
});
await usingApp(async page => {
  assert.equal(await page.locator('.reader-settings select').inputValue(), 'compact');
  await page.locator('.reader-settings select').selectOption('normal');
  await page.getByRole('button', { name: '이어서 읽기', exact: true }).click();
  const before = await page.locator('.study-location').innerText();
  const toggle = page.locator('.library-panel-toggle');
  if (await toggle.getAttribute('aria-expanded') === 'true') await toggle.click();
  assert.equal(await page.locator('.compact-review').count(), 0);
  await page.clock.setFixedTime(new Date(Date.now() + 2 * 86400000));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expandDetails(page.locator('.study-notes'));
  await practice(page, page.locator('.saved-row .practice-button').last(), 1);
  await page.getByRole('button', { name: '길게 읽기', exact: true }).click();
  await page.locator('.reading-pane').waitFor();
  await expandDetails(page.locator('.study-notes'));
  await page.locator('.saved-row .review-question').first().waitFor();
  assert.deepEqual(await page.locator('.saved-row .review-question').allTextContents(), ['나의 질문 2', '나의 질문 1']);
  const scroll = await page.locator('.reading-pane').evaluate(el => { el.scrollTop = 100; return el.scrollTop; });
  assert.ok(scroll > 0);
  await screenshot(page, 'long-reading');
  await practice(page, page.locator('.saved-row .practice-button').first(), 2);
  await page.getByRole('button', { name: '한 부분씩 읽기', exact: true }).click();
  await page.locator('.study-original').waitFor();
  await page.getByRole('button', { name: '복습 2개', exact: true }).click();
  const review = page.locator('.study-review');
  assert.deepEqual(await review.locator('li .review-question').allTextContents(), ['나의 질문 1', '나의 질문 2']);
  assert.doesNotMatch(await review.innerText(), /숨은 답변|흙과 식물이/);
  await review.locator('li button').first().click();
  await review.getByText('나의 질문 1', { exact: true }).waitFor();
  assert.doesNotMatch(await review.innerText(), /숨은 답변/);
  await screenshot(page, 'review-prompt');
  await review.getByRole('button', { name: '지난 답변과 원문 보기' }).click();
  assert.match(await review.innerText(), /숨은 답변 1/);
  await review.getByRole('button', { name: '복습 마치기' }).click();
  await review.getByRole('button', { name: '다음 복습 →' }).click();
  await review.getByText('나의 질문 2', { exact: true }).waitFor();
  await review.getByRole('button', { name: '나중에 하기' }).click();
  await review.waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.compact-review').innerText(), '복습 1개');
  assert.equal(await page.locator('.study-location').innerText(), before);
});

// A reader can leave after three passages and return without starting a review.
let readingOnlyId, readingOnlyLocation;
const readOnlyWorkspace = page => page.evaluate(id => window.swallow.getStudyWorkspace(id), readingOnlyId);
await usingApp(async page => {
  await page.setViewportSize({ width: 1460, height: 912 });
  assert.equal(await page.locator('.library-panel-toggle').getAttribute('aria-expanded'), 'false');
  await page.evaluate(() => window.swallow.addDocument({
    title: '도시의 물 순환', goal: '', source: [
      '가로수는 뿌리로 물을 흡수합니다. 잎에서 수분이 공기 중으로 이동하면 한낮의 열기가 조금 누그러집니다.',
      '흙에 스며들지 못한 빗물은 낮은 곳으로 흘러갑니다. 빗물 정원은 물을 잠시 머물게 합니다.',
      '지하로 스며든 물은 천천히 이동해 하천으로 이어지기도 합니다.',
    ].join(' ').repeat(10),
  }));
  await page.getByRole('heading', { name: '도시의 물 순환' }).waitFor();
  readingOnlyId = (await page.evaluate(() => window.swallow.getState())).library.activeDocumentId;
  await page.locator('.study-original').waitFor();
  await screenshot(page, 'reading-first');
  for (let i = 0; i < 2; i++) {
    const previous = await page.locator('.study-location').innerText();
    await page.locator('.reading-actions .primary-button').press('Enter');
    await page.waitForFunction(text => document.querySelector('.study-location')?.innerText !== text, previous);
  }
  const ws = await readOnlyWorkspace(page);
  readingOnlyLocation = location(ws.session);
  assert.equal(ws.session.step, 'explain');
  assert.equal(ws.notes.length, 0);
  assert.equal(await page.locator('.study-steps, .study-answer, .study-connection, .study-review').count(), 0);
});
await usingApp(async page => {
  await page.getByRole('button', { name: '이어서 읽기', exact: true }).press('Enter');
  await page.locator('.study-original').waitFor();
  const state = await page.evaluate(() => window.swallow.getState());
  assert.equal(state.library.activeDocumentId, readingOnlyId);
  assert.equal(state.library.documents.find(doc => doc.id === readingOnlyId).readUnitIds.length, 0);
  assert.equal(state.dueReviews.filter(item => item.documentId === readingOnlyId).length, 0);
  assert.equal(location((await readOnlyWorkspace(page)).session), readingOnlyLocation);
  await page.getByRole('button', { name: '내 말로 답하기', exact: true }).press('Enter');
  await page.locator('.study-answer').fill('물의 흐름을 생각하며 작성 중입니다.');
  await page.getByRole('button', { name: '읽기로 돌아가기' }).click();
  await page.locator('.study-original').waitFor();
});
await usingApp(async page => {
  await page.getByRole('button', { name: '이어서 읽기', exact: true }).press('Enter');
  await page.getByRole('button', { name: '답변 이어쓰기', exact: true }).press('Enter');
  assert.equal(await page.locator('.study-answer').inputValue(), '물의 흐름을 생각하며 작성 중입니다.');
  assert.equal((await readOnlyWorkspace(page)).notes.length, 0);
});

let unfinishedId;
const unfinishedWorkspace = page => page.evaluate(id => window.swallow.getStudyWorkspace(id), unfinishedId);
const laterName = '나중에 이어쓰고 다음 읽기 →';
await usingApp(async page => {
  await page.evaluate(() => window.swallow.addDocument({ title: '이어 읽기 확인', source: '미완성 답변을 두고 계속 읽는 문장입니다. '.repeat(100), goal: '' }));
  await page.locator('.study-original').waitFor();
  unfinishedId = (await page.evaluate(() => window.swallow.getState())).library.activeDocumentId;
  assert.equal(await page.locator('.study-unfinished').count(), 0);
  const later = page.getByRole('button', { name: laterName, exact: true });
  await page.getByRole('button', { name: '내 말로 답하기', exact: true }).click();
  await page.locator('.study-answer').fill('쓰다 만 첫 답변');

  // A failed draft write is visible and blocks leaving.
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    globalThis.__restoreDrafts = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = function(key, value) { if (key === 'swallow.study-drafts.v1') throw new Error('test quota'); original.call(this, key, value); };
  });
  await page.locator('.study-answer').fill('보관하지 못한 답변');
  await page.locator('.study-pane [role="alert"]').waitFor();
  assert.equal(await later.isDisabled(), true);
  await page.evaluate(() => globalThis.__restoreDrafts());
  await page.locator('.study-answer').fill('쓰다 만 첫 답변');
  await later.click();
  await page.locator('.study-original').waitFor();

  await page.getByRole('button', { name: '내 말로 답하기', exact: true }).click();
  assert.equal(await page.locator('.study-answer').inputValue(), '');
  await page.locator('.study-answer').fill('미리 보던 둘째 답변');
  await page.locator('.study-more > summary').click();
  await page.locator('.study-more button').last().click();
  await page.getByRole('button', { name: '요점노트 저장', exact: true }).waitFor();
  await later.click();
  await page.locator('.study-unfinished').waitFor();
  assert.match(await page.locator('.study-unfinished summary').innerText(), /작성 중 2곳/);
  const saved = await unfinishedWorkspace(page);
  assert.equal(saved.session.passageIndex, 2);
  assert.equal(saved.notes.length, 0);
});
await usingApp(async page => {
  const list = page.locator('.study-start .study-unfinished');
  await list.waitFor();
  assert.equal(await list.getByRole('button').count(), 2);
  await screenshot(page, 'unfinished-list');
  await page.setViewportSize({ width: 1000, height: 680 });
  assert.equal(await list.evaluate(element => element.scrollWidth <= element.clientWidth), true);
  await list.getByRole('button', { name: /^노트 확인하기/ }).press('Enter');
  await page.getByRole('button', { name: '요점노트 저장', exact: true }).waitFor();
  assert.match(await page.locator('.study-turn').innerText(), /미리 보던 둘째 답변/);
  await page.getByRole('button', { name: laterName, exact: true }).click();

  // Reading back to the passage shows its source before the draft.
  const previous = page.getByRole('button', { name: '← 이전 구간', exact: true });
  await previous.click();
  await page.getByRole('button', { name: '노트 확인하기', exact: true }).waitFor();
  await page.locator('.study-original').waitFor();
  await previous.click();
  await page.getByRole('button', { name: '답변 이어쓰기', exact: true }).click();
  assert.equal(await page.locator('.study-answer').inputValue(), '쓰다 만 첫 답변');
  await screenshot(page, 'unfinished-answer');
  await page.getByRole('button', { name: '요점노트에 저장하고 다음으로', exact: true }).click();
  await page.getByRole('button', { name: '노트 확인하기', exact: true }).click();
  await page.getByRole('button', { name: '요점노트 저장', exact: true }).click();
  await page.locator('.study-complete').waitFor();
  const saved = await unfinishedWorkspace(page);
  assert.deepEqual(saved.notes.map(note => note.userAnswer).sort(), ['미리 보던 둘째 답변', '쓰다 만 첫 답변']);
  assert.equal(saved.session.parked, undefined);
  await page.evaluate(id => window.swallow.study({ type: 'delete-document', documentId: id }), unfinishedId);
});

await usingApp(async page => {
  await page.evaluate(() => window.swallow.addDocument({ title: '전환 확인', source: '전환 전후의 답변과 예약입니다. '.repeat(100), goal: '' }));
  await page.locator('.study-original').waitFor();
  const freeReading = page.getByRole('button', { name: '길게 읽기', exact: true });
  const guidedStudy = page.getByRole('button', { name: '한 부분씩 읽기', exact: true });
  await freeReading.click();
  assert.equal(await page.locator('.recall-input, .rating-section, .guide-section').count(), 0);
  await page.locator('.long-answer').click();
  await page.locator('.recall-input').fill('긴 글 답변');
  await page.getByRole('button', { name: '답안 저장', exact: true }).click();
  await page.locator('.rating-buttons button').first().click();
  await page.locator('.rating-section .next-review').waitFor();
  const snapshot = () => page.evaluate(async () => {
    const state = await window.swallow.getState();
    const doc = state.library.documents.find(item => item.id === state.library.activeDocumentId);
    return [doc, state.dueReviews, await window.swallow.getStudyWorkspace(doc.id)];
  });
  const scheduled = await snapshot();
  await page.locator('.recall-input').fill('예약을 유지할 수정 초안');
  await withoutWrites(page, async () => {
    await guidedStudy.click();
    await freeReading.click();
    assert.deepEqual(await snapshot(), scheduled);
  });
  assert.equal(await page.locator('.recall-input, .rating-section').count(), 0);
  await page.locator('.long-answer').click();
  assert.equal(await page.locator('.recall-input').inputValue(), '예약을 유지할 수정 초안');
  assert.equal(await page.locator('.rating-section').count(), 0);
  await page.locator('.recall-input').fill('긴 글 답변');
  await page.locator('.close-long-tool').click();
  await page.setViewportSize({ width: 1000, height: 680 });
  await page.locator('.long-answer').click();
  await page.locator('.recall-input').waitFor();
  await page.locator('.close-long-tool').click();
  await page.locator('.auxiliary-pane').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement.matches('.long-answer'));
  await page.clock.setFixedTime(new Date(Date.now() + 2 * 86400000));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.locator('.compact-review, .review-button').filter({ visible: true }).first().click();
  const legacy = page.locator('.study-review li button').filter({ hasText: '전환 확인' });
  assert.match(await legacy.innerText(), /길게 읽기/);
  assert.doesNotMatch(await legacy.innerText(), /긴 글 답변|나의 질문/);
  await legacy.click();
  await page.locator('.recall-input').waitFor();
  assert.equal(await page.locator('.recall-input').inputValue(), '긴 글 답변');
});

// Isolated process only. Delay one response past close and fail the next lookup.
await usingApp(async (page, app) => {
  await page.evaluate(async () => {
    const state = await window.swallow.getState();
    await window.swallow.study({ type: 'select-document', documentId: state.documents.find(doc => doc.title === '빗물 정원의 역할').id });
  });
  await page.getByRole('button', { name: '이어서 읽기', exact: true }).click();
  await expandDetails(page.locator('.study-notes'));
  const notes = await page.evaluate(async () => (await window.swallow.getStudyWorkspace((await window.swallow.getState()).library.activeDocumentId)).notes);
  await app.evaluate(({ ipcMain }, notes) => {
    let attempt = 0;
    ipcMain.removeHandler('swallow:study-note');
    ipcMain.handle('swallow:study-note', async (_, id) => {
      const result = { ok: true, value: notes.find(note => note.id === id) };
      if (++attempt === 1) return new Promise(resolve => { globalThis.releaseNote = () => resolve(result); });
      if (attempt === 2) return { ok: false };
      return result;
    });
  }, notes);
  await withoutWrites(page, async () => {
    const buttons = page.locator('.saved-row .practice-button');
    await buttons.first().click();
    await page.locator('.practice [role=status]').waitFor();
    await page.keyboard.press('Escape');
    await buttons.last().click();
    await page.locator('.practice [role=alert]').waitFor();
    await page.locator('.practice button.secondary-button').last().click();
    await page.locator('.practice').getByText('나의 질문 1', { exact: true }).waitFor();
    await app.evaluate(() => globalThis.releaseNote());
    await page.locator('.practice .primary-button').click();
    assert.match(await page.locator('.practice').innerText(), /숨은 답변 1/);
    assert.doesNotMatch(await page.locator('.practice').innerText(), /숨은 답변 2/);
    await page.keyboard.press('Escape');
    await page.locator('.practice').waitFor({ state: 'hidden' });
  });
});

// Both saved notes in this material use the same generic prompt and have no subheadings.
const longQuestion = '소나기가 내리면 빗물 정원과 포장도로에서 물의 흐름이 어떻게 달라질까요? 두 장소의 차이를 흙과 식물의 역할을 중심으로 설명해 보세요.\n'.padEnd(1495, 'a') + ' 질문 끝';
const defaults = ['1구간 2번째 부분', '1구간 1번째 부분'].map(part => part + ' · ‘빗물 정원의 역할’에서 기억나는 핵심은 무엇인가요?');
const openDue = async page => {
  await page.clock.setFixedTime(new Date(Date.now() + 2 * 86400000));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.locator('.compact-review:visible, .review-button:visible').first().click();
  await page.locator('.study-review li button').first().waitFor();
};
const checkClamp = async el => {
  assert.equal(await el.getAttribute('title'), longQuestion);
  assert.ok(await el.evaluate(node => node.scrollHeight > node.clientHeight && node.clientWidth >= node.scrollWidth));
};
await usingApp(async page => {
  await page.getByRole('button', { name: '이어서 읽기', exact: true }).click();
  await page.locator('.study-original').waitFor();
  const id = await page.evaluate(async () => {
    const bridge = window.swallow, id = (await bridge.getState()).library.activeDocumentId;
    const folder = await bridge.createFolder('질문 구별');
    await bridge.moveDocument(id, folder.id);
    await bridge.scheduleNoteReview((await bridge.getStudyWorkspace(id)).notes[1].id, 'again');
    return id;
  });
  const snapshot = () => page.evaluate(async id => {
    const { dueReviews, library } = await window.swallow.getState();
    return [library, dueReviews.map(({ prompt, ...item }) => item), (await window.swallow.getStudyWorkspace(id)).session];
  }, id);
  const initial = await snapshot();
  await expandDetails(page.locator('.study-notes'));
  const rows = page.locator('.saved-row');
  const edit = async (row, question) => {
    const saved = row.locator('.saved-note');
    await expandDetails(saved);
    await saved.getByRole('button', { name: '요점노트 열기' }).click();
    const editor = page.locator('.review-editor');
    await expandDetails(editor);
    if (question) await editor.locator('textarea').fill(question);
    await editor.getByRole('button', { name: question ? '질문 저장' : '원래 질문으로' }).click();
    await editor.getByRole('status').waitFor();
    const displayed = await editor.locator('textarea').inputValue();
    await page.keyboard.press('Escape');
    await page.locator('.study-note-dialog').waitFor({ state: 'hidden' });
    await saved.locator(':scope > summary').click();
    assert.equal(await saved.locator('.review-question').textContent(), displayed);
  };
  await edit(rows.first(), null);
  await edit(rows.last(), null);
  assert.deepEqual(await rows.locator('.review-question').allTextContents(), defaults);
  await screenshot(page, 'review-defaults');
  await withoutWrites(page, async () => {
    await rows.first().locator('.practice-button').click();
    const view = page.locator('.practice');
    assert.equal(await view.locator('h3').innerText(), defaults[0]);
    assert.doesNotMatch(await view.textContent(), /숨은 답변|흙과 식물이/);
    await view.locator('summary').click();
    await view.locator('details p').waitFor();
    assert.match(await view.innerText(), /흙과 식물이/);
    await page.keyboard.press('Escape');
    await view.waitFor({ state: 'hidden' });
  });
  await edit(rows.last(), longQuestion);
  await checkClamp(rows.last().locator('.review-question'));
  assert.deepEqual(await snapshot(), initial);
  await page.getByRole('button', { name: '내 말로 답하기', exact: true }).click();
  await page.locator('.study-answer').fill('질문 목록을 열어도 남는 초안');
  await page.setViewportSize({ width: 1000, height: 680 });
  await page.locator('.library-panel-toggle[aria-expanded=false]').click();
  await page.getByRole('button', { name: '질문 구별', exact: true }).click();
  await withoutWrites(page, async () => {
    await openDue(page);
    const review = page.locator('.study-review');
    assert.deepEqual(await review.locator('li .review-question').allTextContents(), [defaults[0], longQuestion]);
    assert.doesNotMatch(await review.innerText(), /전환 확인|숨은 답변|흙과 식물이/);
    await checkClamp(review.locator('.review-question').last());
    await screenshot(page, 'review-list-small');
    await review.locator('li button').last().press('Enter');
    assert.equal(await review.locator('h3').textContent(), longQuestion);
    assert.ok(await review.evaluate(el => el.scrollWidth <= el.clientWidth));
    await page.keyboard.press('Escape');
    await review.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.study-answer').inputValue(), '질문 목록을 열어도 남는 초안');
  });
});
await usingApp(async page => {
  await page.setViewportSize({ width: 1000, height: 680 });
  await page.evaluate(() => window.swallow.setLanguagePreferences({ uiLocale: 'en', responseLanguage: 'ko' }));
  await page.getByRole('button', { name: 'Side panel', exact: true, expanded: false }).click();
  await expandDetails(page.locator('.study-notes'));
  const rows = page.locator('.saved-row');
  const english = 'Section 1, part 2 · What do you remember about “빗물 정원의 역할”?';
  assert.deepEqual(await rows.locator('.review-question').allTextContents(), [english, longQuestion]);
  assert.ok(await page.locator('.auxiliary-pane').evaluate(el => el.clientWidth >= 300 && el.scrollWidth <= el.clientWidth));
  await checkClamp(rows.last().locator('.review-question'));
  await screenshot(page, 'review-notes-en-small');
  await page.keyboard.press('Escape');
  await page.locator('.auxiliary-pane').waitFor({ state: 'hidden' });
  await openDue(page);
  const review = page.locator('.study-review');
  const prompts = await review.locator('li .review-question').allTextContents();
  assert.ok(prompts.includes(english) && prompts.includes(longQuestion) && prompts.includes('전환 확인'));
  await review.locator('li button').filter({ hasText: english }).click();
  assert.equal(await review.locator('h3').innerText(), english);
  assert.doesNotMatch(await review.textContent(), /숨은 답변|흙과 식물이/);
});

const verification = new LibraryStore(join(data, 'library.json'));
try {
  await verification.load();
  const doc = verification.exportLibrary().documents.find(item => item.id === documentId);
  assert.equal(doc.source, originalSource, 'UI 공부 과정은 원본 자료를 변경하지 않습니다.');
  const saved = verification.studyWorkspace(documentId);
  assert.equal(saved.notes.length, 2); assert.equal(saved.session.step, 'done');
  assert.equal(saved.notes.find(note => note.summaryOrigin === 'source').userAnswer, draft);
  assert.equal(saved.notes.find(note => note.summaryOrigin === 'ai').guideModel, 'ui-synthetic-model');
} finally { verification.close(); }
assert.deepEqual(errors, []);
console.log('Guided study UI passed: 예제 자동 시작 → 노트 열기 → 새 자료 공부 시작 → 질문 → 미저장 초안 재시작 복원 → 용어 로컬검색/추가 → 노트 저장 → 다음 → 이어하기.');
console.log('Synthetic AI UI passed: 설명·질문·모델·정확한 인용이 노트에 표시되고 재시작 후에도 원문과 답변을 보존합니다. 실제 AI 요청 없음.');
console.log('미완성 이어 읽기 passed: 답변·노트 미리보기 이탈, 재시작 후 목록과 원문에서 복귀, 임시 보관 실패 시 이동 차단.');
console.log('Read-only progression passed: 상단 AI 연결 열기, 원문에서 답변·노트 저장 없이 앞뒤 이동, 마지막 안내, 재시작 위치 복원.');
console.log('읽기 방식 전환과 예약 보존, 즉시 복습의 SQLite 무변경·초안·스크롤·포커스 복원, 조회 실패·지연 응답 통과.');
console.log('읽기 설정, 3개 부분 읽기와 초안 재시작 복원, 개인 질문과 연속 복습·건너뛰기 통과.');
console.log('기본 질문 구별, 두 방식의 목록, 질문 편집·초기화·재실행, 폴더별 예약과 1000×680 한영 긴 질문 검증 통과.');
console.log(speechResult);
console.log('Renderer pageerrors: 0');
console.log('임시 저장소: ' + data);
console.log('스크린샷: ' + join(artifacts, 'guided-study-*.png'));
