import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { _electron as electron } from 'playwright';
import { LibraryStore } from '../dist-electron/electron/library.js';
import { createDocument } from '../dist-electron/src/learning/document.js';
import { pdfSource } from '../dist-electron/src/learning/pdf.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const packagedApp = process.argv[2];
const data = await mkdtemp(join(tmpdir(), 'swallow-learning-ux-'));
const output = process.env.SWALLOW_UX_OUTPUT || join(root, 'artifacts/learning-ux-2026-11-29/ui');
await mkdir(output, { recursive: true });
const requests = [], errors = [];
let hold = false, fail = false;
const server = createServer(async (req, res) => {
  let raw = ''; for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : undefined;
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/api/version') return res.end('{"version":"0.24.0"}');
  if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'ux-fixture:latest', model: 'ux-fixture:latest', digest: 'b'.repeat(64), size: 1024, details: { format: 'gguf', family: 'llama' } }] }));
  if (req.url === '/api/show') return res.end(JSON.stringify({ capabilities: ['completion'], details: { format: 'gguf' }, model_info: { 'general.architecture': 'llama', 'llama.context_length': 32768 } }));
  if (req.url !== '/api/chat') { res.statusCode = 404; return res.end('{}'); }
  const payload = JSON.parse(body.messages.find(message => message.role === 'user').content);
  requests.push({ payload, schema: body.format });
  if (hold) return;
  if (fail) { res.statusCode = 503; return res.end('{}'); }
  const content = body.format.properties.verdict ? { reason: '합성 원문 일치', verdict: 'pass' }
    : payload.answer !== undefined ? { assessment: '정오를 자동 판정하지 않습니다. 아래 원문 근거를 자신의 답변과 비교하세요.', missingPoints: [payload.source.slice(0, 20)], nextStep: '원문을 확인하세요.' }
    : { overview: '선택한 원문은 학습 내용을 작은 단위로 읽고 직접 떠올리는 방법을 설명합니다.', keyPoints: [{ title: '원문 근거', explanation: '문장을 확인하며 자신의 말로 설명하는 연습입니다.', quote: payload.source.slice(0, 30) }], question: payload.sourceQuestion ?? '어떻게 공부하나요?' };
  res.end(JSON.stringify({ model: body.model, done: true, done_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(content) } }));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const source = Array.from({ length: 30 }, (_, i) => `학습 원칙 ${i + 1}: 내용을 작은 단위로 읽고 자신의 말로 직접 떠올립니다. 답변을 기록하면 다시 확인할 수 있습니다.`).join('\n\n');
const study = createDocument({ title: 'UX 격리 학습', source, goal: '' }, { id: 'ux-study' });
const extracted = pdfSource([{ text: 'PDF 원문 텍스트를 선택해 질문합니다. 이미지를 보내지 않습니다.', method: 'text' }]);
const pdf = createDocument({ title: '격리 PDF 텍스트', source: extracted.source, goal: '', pdf: { assetId: 'c'.repeat(64), pages: extracted.pages } }, { id: 'ux-pdf' });
let rich;
try { rich = JSON.parse(await readFile(join(root, 'artifacts/shared-code-2026-11-29/live/document.json'), 'utf8')); } catch {}
const store = new LibraryStore(join(data, 'library.json')); await store.load();
await store.update(library => ({ ...library, documents: [...(rich ? [rich] : []), pdf, study], activeDocumentId: study.id })); store.close();
let app, page;
const state = () => page.evaluate(() => window.swallow.getState());
const workspace = () => page.evaluate(id => window.swallow.getStudyWorkspace(id), study.id);
const snapshot = name => page.screenshot({ path: join(output, name + '.png') });
async function launch() {
  const env = { ...process.env, SWALLOW_DATA_DIR: data }; delete env.SWALLOW_DEV_URL;
  app = await electron.launch({ executablePath: packagedApp ? join(packagedApp, 'Contents/MacOS/Swallow') : electronPath, args: packagedApp ? [] : ['.'], cwd: root, env });
  page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', error => errors.push(error.message));
  await page.locator('.add-button').waitFor(); await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => window.swallow.setLanguagePreferences({ uiLocale: 'ko', responseLanguage: 'ko' }));
}
async function selectSource(context = false, repeated = false) {
  const selector = '.study-original .study-source';
  await page.locator(selector).waitFor();
  await page.locator(selector).focus();
  await page.locator(selector).evaluate((element, { context, repeated }) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT); let node;
    while ((node = walker.nextNode())) if (node.textContent.trim().length > 10) break;
    const range = document.createRange(); range.selectNodeContents(node);
    if (repeated) { const offset = node.textContent.lastIndexOf('학습'); range.setStart(node, offset); range.setEnd(node, offset + 2); }
    const selected = window.getSelection(); selected.removeAllRanges(); selected.addRange(range);
    element.dispatchEvent(new MouseEvent(context ? 'contextmenu' : 'mouseup', { bubbles: true, cancelable: true, button: context ? 2 : 0 }));
  }, { context, repeated });
  if (!context) await page.getByRole('button', { name: '선택한 내용에 질문', exact: true }).click();
  await page.getByRole('textbox', { name: '선택한 내용에 대한 질문', exact: true }).waitFor();
  await page.waitForFunction(() => document.activeElement?.matches('.source-questions textarea'));
}
try {
  await launch();
  assert.equal(await page.locator('.source-translation:visible').count(), 0);
  assert.equal(await page.locator('#model-select:visible').count(), 0);
  await page.getByRole('button', { name: '공부 시작', exact: true }).click();
  await snapshot('study-before-feedback');
  // Native Tab/Enter activation: do not synthesize a DOM selection for this path.
  const sourceRoot = page.locator('.study-original .study-source');
  const sourceText = await sourceRoot.locator('.source-plain').innerText();
  await sourceRoot.focus(); await page.keyboard.press('Tab');
  assert.equal(await page.getByRole('button', { name: '현재 구간에 질문', exact: true }).evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Enter');
  const keyboardQuestion = page.getByRole('textbox', { name: '선택한 내용에 대한 질문', exact: true });
  await keyboardQuestion.waitFor();
  await page.waitForFunction(() => document.activeElement?.matches('.source-questions textarea'));
  assert.equal(await keyboardQuestion.evaluate(el => el === document.activeElement), true);
  assert.equal(await page.locator('.question-selection blockquote').innerText(), sourceText);
  assert.equal(await page.getByRole('checkbox', { name: '답변을 받으면 질문 노트에 보관', exact: true }).isChecked(), false);
  await page.evaluate(port => window.swallow.connectOllama({ host: '127.0.0.1', port }), port);
  const models = (await state()).models; assert.ok(models.length);
  await page.evaluate(model => window.swallow.study({ type: 'select-model', model }), models[0].slug);
  await keyboardQuestion.pressSequentially('이 구간의 내용을 설명해 주세요.');
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  assert.equal(await page.getByRole('button', { name: '질문 보내기', exact: true }).evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Enter'); await page.locator('.question-result').waitFor();
  assert.equal(requests.find(request => request.payload.sourceQuestion).payload.source, sourceText);
  assert.equal((await state()).library.documents.find(doc => doc.id === study.id).questionNotes?.length ?? 0, 0);
  await snapshot('keyboard-question');
  await page.getByRole('button', { name: '한 가지 질문에 답해보기 →', exact: true }).click();
  await page.locator('.study-answer').fill('작은 단위로 읽고 내용을 직접 떠올리며 학습합니다.');
  await page.getByRole('button', { name: '답변 저장하고 피드백 받기', exact: true }).click();
  await page.locator('.study-turn .feedback-content').waitFor();
  const before = await workspace(); assert.ok(before.session.answerFeedback);
  await snapshot('feedback-direct-next');
  const documentBeforeComplete = (await state()).library.documents.find(doc => doc.id === study.id);
  hold = true;
  await page.getByRole('button', { name: '번역', exact: true }).first().click();
  await page.locator('.source-translation:visible .translation-controls button').first().click();
  await page.waitForFunction(() => window.swallow.getState().then(value => value.busy?.translationScope === 'passage'));
  await page.getByRole('button', { name: '학습', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: '기록 저장하고 다음 구간 →', exact: true }).isDisabled(), true);
  assert.deepEqual(await workspace(), before);
  await page.evaluate(() => window.swallow.cancelRequest());
  await page.waitForFunction(() => window.swallow.getState().then(value => !value.busy));
  await page.getByRole('button', { name: '번역', exact: true }).first().click();
  await page.getByRole('button', { name: '전체 자료 초안 만들기', exact: true }).click();
  await page.waitForFunction(() => window.swallow.getState().then(value => value.busy?.translationScope === 'document'));
  const translating = (await state()).busy;
  await page.getByRole('button', { name: '학습', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: '기록 저장하고 다음 구간 →', exact: true }).isEnabled(), true);
  await page.getByRole('button', { name: '기록 저장하고 다음 구간 →', exact: true }).click();
  await page.waitForFunction(async id => (await window.swallow.getStudyWorkspace(id)).session.step === 'explain', study.id);
  const after = await workspace(); assert.equal(after.notes.length, 1); assert.deepEqual(after.notes[0].answerFeedback, before.session.answerFeedback); assert.equal(after.notes[0].userAnswer, before.session.answer);
  assert.notEqual(after.session.passageIndex, before.session.passageIndex);
  assert.deepEqual((await state()).busy, translating, 'completion must leave the whole-document translation running');
  assert.deepEqual((await state()).library.documents.find(doc => doc.id === study.id), documentBeforeComplete);
  await page.evaluate(() => window.swallow.cancelRequest()); hold = false;
  await page.waitForFunction(() => window.swallow.getState().then(value => !value.busy));
  // Acknowledge the separate translation cancellation before testing question alerts.
  await page.locator('.notice-bar').getByRole('button').click();
  await selectSource(false, true);
  assert.equal(await page.locator('.question-selection blockquote').innerText(), '학습');
  await selectSource();
  const question = page.getByRole('textbox', { name: '선택한 내용에 대한 질문', exact: true });
  await question.fill('이 부분은 어떤 학습 방법을 설명하나요?');
  const selected = await page.locator('.question-selection blockquote').innerText();
  await page.getByRole('button', { name: '질문 보내기', exact: true }).click();
  await page.locator('.question-result').waitFor();
  assert.equal((await state()).library.documents.find(doc => doc.id === study.id).questionNotes?.length ?? 0, 0);
  const sent = requests.findLast(request => request.payload.sourceQuestion);
  assert.deepEqual(Object.keys(sent.payload).sort(), ['source', 'sourceQuestion']); assert.equal(sent.payload.source, selected);
  await page.getByRole('button', { name: '질문·답변 보관', exact: true }).click();
  await page.getByRole('button', { name: '질문 노트에 보관됨', exact: true }).waitFor();
  assert.equal((await state()).library.documents.find(doc => doc.id === study.id).questionNotes.length, 1);
  await snapshot('selected-question-saved');
  await selectSource(true); await question.fill('취소 검증 질문입니다.'); hold = true;
  await page.getByRole('button', { name: '질문 보내기', exact: true }).click();
  await page.waitForFunction(() => window.swallow.getState().then(value => value.busy?.kind === 'question'));
  assert.equal(await page.getByText('원문을 바탕으로 가이드를 만드는 중…', { exact: true }).count(), 0);
  await page.locator('.source-questions').getByRole('status').filter({ hasText: '답변 기다리는 중…' }).waitFor();
  await page.locator('.source-questions').getByRole('button', { name: 'AI 요청 취소', exact: true }).click(); hold = false;
  await page.getByText('질문 요청을 취소했습니다. 선택문과 질문은 유지했습니다.', { exact: true }).waitFor();
  assert.equal(await question.inputValue(), '취소 검증 질문입니다.');
  assert.equal(await page.locator('.notice-bar').count(), 0);
  assert.equal(await page.getByRole('alert').count(), 1);
  assert.equal((await state()).library.documents.find(doc => doc.id === study.id).questionNotes.length, 1);
  fail = true; await page.getByRole('button', { name: '질문 보내기', exact: true }).click();
  await page.locator('.source-questions .inline-error').filter({ hasNotText: '질문 요청을 취소했습니다.' }).waitFor(); fail = false;
  assert.equal(await question.inputValue(), '취소 검증 질문입니다.');
  assert.equal(await page.locator('.notice-bar').count(), 0);
  assert.equal(await page.getByRole('alert').count(), 1);
  // A saved note and the original learning record survive temporary errors.
  assert.equal((await workspace()).notes.length, 1);
  await page.getByRole('button', { name: '번역', exact: true }).first().click();
  await page.locator('.source-translation:visible').waitFor();
  assert.equal(await page.locator('.study-answer:visible').count(), 0);
  await snapshot('translation-mode');
  await page.getByRole('button', { name: '학습', exact: true }).click();
  const divider = page.getByRole('separator', { name: '자료 목록 너비 조절', exact: true });
  await divider.focus(); await divider.press('ArrowRight'); assert.equal(await divider.getAttribute('aria-valuenow'), '240');
  const box = await divider.boundingBox(); await page.mouse.move(box.x + 3, box.y + 100); await page.mouse.down(); await page.mouse.move(box.x + 83, box.y + 100); await page.mouse.up();
  assert.equal(await divider.getAttribute('aria-valuenow'), '320');
  const right = page.getByRole('separator', { name: '보조 패널 너비 조절', exact: true }); await right.focus(); await right.press('ArrowLeft');
  assert.equal(await right.getAttribute('aria-valuenow'), '366');
  await page.getByRole('button', { name: '자료 목록 접기', exact: true }).click(); assert.equal(await page.locator('.library-pane:visible').count(), 0);
  await page.getByRole('button', { name: '자료 목록 펼치기', exact: true }).click();
  await page.setViewportSize({ width: 780, height: 850 });
  await page.locator('.library-pane').waitFor({ state: 'hidden' }); await page.locator('.auxiliary-pane').waitFor({ state: 'hidden' });
  assert.ok((await page.locator('.study-pane').boundingBox()).width >= 700);
  await sourceRoot.focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
  await page.locator('.auxiliary-pane:visible').waitFor();
  await page.waitForFunction(() => document.activeElement?.matches('.source-questions textarea'));
  assert.equal(await keyboardQuestion.evaluate(el => el === document.activeElement), true);
  assert.equal(await page.locator('.auxiliary-pane').getAttribute('aria-modal'), 'true');
  await page.keyboard.press('Escape'); await page.locator('.auxiliary-pane').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '보조 패널', exact: true }).click(); await page.locator('.auxiliary-pane:visible').waitFor(); await snapshot('narrow-panel');
  await page.keyboard.press('Shift+Tab'); assert.ok(await page.evaluate(() => document.activeElement.closest('#auxiliary-panel') !== null));
  await page.keyboard.press('Escape'); await page.locator('.auxiliary-pane').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement === document.querySelector('.workspace-toolbar [aria-controls="auxiliary-panel"]'));
  assert.equal(await page.getByRole('button', { name: '보조 패널', exact: true }).evaluate(el => el === document.activeElement), true);
  await page.getByRole('button', { name: '보조 패널', exact: true }).click();
  await page.getByRole('button', { name: '보조 패널 접기', exact: true }).click();
  await page.getByRole('button', { name: '자료 목록 펼치기', exact: true }).click();
  await page.locator('.add-button').click(); await page.locator('dialog[open]').waitFor();
  await page.keyboard.press('Tab'); assert.ok(await page.evaluate(() => !!document.activeElement.closest('dialog')));
  await page.keyboard.press('Escape'); await page.locator('dialog[open]').waitFor({ state: 'hidden' });
  await page.keyboard.press('Escape'); await page.locator('.library-pane').waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  assert.equal(await divider.getAttribute('aria-valuenow'), '320');
  if (rich) {
    await page.evaluate(id => window.swallow.study({ type: 'select-document', documentId: id }), rich.id);
    await page.getByRole('button', { name: '자유 읽기', exact: true }).click();
    await page.getByRole('button', { name: '보조 패널', exact: true }).click();
    const findTag = (tree, tag) => typeof tree !== 'string' && (tree.tag === tag || tree.children.some(child => findTag(child, tag)));
    for (const [kind, predicate] of [['text', b => b.kind === 'rich' && b.tree.tag === 'p'], ['code', b => b.kind === 'rich' && findTag(b.tree, 'pre')], ['table', b => b.kind === 'rich' && findTag(b.tree, 'table')], ['image', b => b.kind === 'rich' && findTag(b.tree, 'img')]]) {
      const block = rich.webBlocks.find(predicate); if (!block) continue;
      const position = rich.units.findIndex(unit => unit.start <= block.start && unit.end > block.start);
      await page.evaluate(({ id, position }) => window.swallow.study({ type: 'select-unit', documentId: id, position }), { id: rich.id, position });
      const target = page.locator(kind === 'code' ? '.reading-pane pre' : kind === 'table' ? '.reading-pane table' : kind === 'image' ? '.reading-pane img' : '.reading-pane .rich-source-prose').first();
      await target.scrollIntoViewIfNeeded();
      await snapshot('existing-codetrace-' + kind);
      await target.screenshot({ path: join(output, 'existing-block-' + kind + '.png') });
    }
    const loaded = (await state()).library.documents.find(doc => doc.id === rich.id);
    assert.equal(loaded.source, rich.source); assert.deepEqual(loaded.webBlocks, rich.webBlocks); assert.deepEqual(loaded.units, rich.units); assert.deepEqual(loaded.translations, rich.translations);
  }
  await page.evaluate(id => window.swallow.study({ type: 'select-document', documentId: id }), pdf.id);
  if (await page.getByRole('button', { name: '같이 공부하기', exact: true }).count()) await page.getByRole('button', { name: '같이 공부하기', exact: true }).click();
  await page.getByRole('button', { name: '공부 시작', exact: true }).click();
  await selectSource(); await question.fill('이 부분을 설명해 주세요.');
  assert.equal(await page.getByRole('button', { name: '질문 보내기', exact: true }).isEnabled(), true);
  await page.getByRole('button', { name: '질문 보내기', exact: true }).click(); await page.locator('.question-result').waitFor();
  assert.ok(requests.some(request => request.payload.sourceQuestion && request.payload.source.includes('PDF 원문 텍스트')));
  await app.close(); app = null;
  await launch();
  await page.evaluate(id => window.swallow.study({ type: 'select-document', documentId: id }), study.id);
  assert.equal(await page.getByRole('separator', { name: '자료 목록 너비 조절', exact: true }).getAttribute('aria-valuenow'), '320');
  const restored = (await state()).library.documents.find(doc => doc.id === study.id); assert.equal(restored.questionNotes.length, 1); assert.equal(restored.source, source);
  assert.equal((await workspace()).notes.length, 1);
  assert.deepEqual(errors, []);
  await writeFile(join(output, 'result.json'), JSON.stringify({ status: 'passed', data, requests: requests.length, savedQuestions: restored.questionNotes.length, existingDocumentChecked: !!rich, errors }, null, 2));
  console.log(JSON.stringify({ status: 'passed', output, data }));
} catch (error) {
  if (page) { await snapshot('failure').catch(() => {}); await writeFile(join(output, 'failure.txt'), await page.locator('body').innerText().catch(() => '')); }
  throw error;
} finally { if (app) await app.close().catch(() => {}); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
