// Synthetic local PDFs only. Never opens the user's library or calls AI.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { _electron as electron } from 'playwright';
import { LibraryStore } from '../dist-electron/electron/library.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const packagedApp = process.argv.find(arg => arg.endsWith('.app'));
const data = await mkdtemp(join(tmpdir(), 'swallow-pdf-passages-'));
const output = process.env.SWALLOW_PDF_OUTPUT || join(root, 'artifacts/pdf-passages-2026-12-02', process.argv.includes('--reproduce') ? 'before' : 'after');
await mkdir(output, { recursive: true });
const errors = [];
let app, page;
const state = () => page.evaluate(() => window.swallow.getState());
const workspace = id => page.evaluate(id => window.swallow.getStudyWorkspace(id), id);
const reader = () => page.locator('.pdf-reader:visible');
async function visiblePage(number) {
  const image = reader().locator('.pdf-page-preview img');
  await image.waitFor({ timeout: 30000 });
  await page.waitForFunction(number => {
    const image = [...document.querySelectorAll('.pdf-page-preview img')].find(el => el.checkVisibility());
    return image?.alt.startsWith(`원본 PDF ${number}쪽`) && image.complete && image.naturalWidth > 0;
  }, number);
  assert.equal(await reader().count(), 1, 'Only the active mode should mount a visible PDF reader');
}
async function snapshot(name) {
  await reader().locator('.pdf-page-preview').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(output, name + '.png') });
}
async function nextPassage() {
  await page.getByRole('button', { name: '다음 구간 →', exact: true }).first().click();
}
async function launch() {
  const env = { ...process.env, SWALLOW_DATA_DIR: data }; delete env.SWALLOW_DEV_URL;
  app = await electron.launch({ executablePath: packagedApp ? join(packagedApp, 'Contents/MacOS/Swallow') : electronPath, args: packagedApp ? [] : ['.'], cwd: root, env });
  page = await app.firstWindow(); page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await page.locator('.add-button').waitFor();
  await page.setViewportSize({ width: 1440, height: 1000 });
}
async function importPdf(name, start = true) {
  await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, join(root, 'tests/fixtures/pdf', name));
  await page.getByRole('button', { name: /^파일 가져오기/ }).click();
  const chooser = page.getByRole('dialog', { name: '파일 가져오기', exact: true });
  await chooser.getByRole('button', { name: '파일 선택', exact: true }).click();
  await chooser.waitFor({ state: 'hidden', timeout: 60000 });
  if (start) {
    await page.getByRole('button', { name: '공부 시작', exact: true }).click();
    await page.locator('.study-original').waitFor();
  }
}
try {
  await launch();
  await importPdf('diagram.pdf');
  // The regression: a successful import and a valid image were hidden by default.
  const image = page.locator('.study-pdf .pdf-page-preview img');
  await image.waitFor({ state: 'attached', timeout: 30000 });
  await page.waitForFunction(() => [...document.querySelectorAll('.study-pdf img')].some(img => img.complete && img.naturalWidth > 0));
  const visible = await image.isVisible();
  await page.screenshot({ path: join(output, 'study.png') });
  if (!visible) {
    await page.locator('.study-pdf > summary').click();
    await image.waitFor();
    await page.screenshot({ path: join(output, 'manually-opened.png') });
  }
  assert.equal(visible, true, 'The current passage must show its original diagram without opening a hidden PDF disclosure');
  await visiblePage(1);
  await snapshot('study-figures');
  const imported = (await state()).library.documents[0];
  const pdfPath = join(data, 'pdf', imported.pdf.assetId + '.pdf');
  const pdfBytes = await readFile(pdfPath);
  assert.deepEqual(pdfBytes, await readFile(join(root, 'tests/fixtures/pdf/diagram.pdf')));
  // Page browsing and zoom must not move the study session.
  const initialWorkspace = await workspace(imported.id);
  await reader().getByRole('button', { name: '다음 쪽', exact: true }).click();
  await visiblePage(2);
  assert.deepEqual(await workspace(imported.id), initialWorkspace);
  await reader().getByRole('button', { name: '학습 구간 1쪽으로', exact: true }).click();
  await visiblePage(1);
  await reader().getByRole('button', { name: '그림·페이지 확대 ↗', exact: true }).click();
  await page.getByRole('slider', { name: 'PDF 확대 비율' }).fill('200');
  await page.screenshot({ path: join(output, 'zoom.png') });
  await page.keyboard.press('Escape');
  await page.locator('.pdf-dialog[open]').waitFor({ state: 'hidden' });
  // Keep real persisted notes, recall, folder membership and learning position.
  await reader().locator('.pdf-note > summary').click();
  await reader().getByRole('textbox', { name: 'PDF 1쪽 그림 메모' }).fill('A → B 도식 보존');
  await reader().getByRole('button', { name: '메모 저장', exact: true }).click();
  await page.waitForFunction(async id => (await window.swallow.getState()).library.documents.find(doc => doc.id === id).pdf.pages[0].note === 'A → B 도식 보존', imported.id);
  const folder = await page.evaluate(async id => {
    const folder = await window.swallow.createFolder('도식 학습');
    await window.swallow.moveDocument(id, folder.id);
    await window.swallow.study({ type: 'save-recall', documentId: id, unitId: 'unit-0', answer: '기존 회상 답안' });
    return folder;
  }, imported.id);
  await page.getByRole('button', { name: '한 가지 질문에 답해보기 →', exact: true }).click();
  await page.locator('.study-answer').waitFor();
  assert.equal(await page.locator('.pdf-reader:visible').count(), 0, 'Recall initially hides the source diagram');
  await page.getByText('막히면 원문 다시 보기', { exact: true }).click();
  await visiblePage(1);
  await snapshot('recall-source');
  await page.locator('.study-answer').fill('저수지 A에서 탱크 B로 흐릅니다.');
  await page.getByRole('button', { name: '기록 저장하고 다음 구간 →', exact: true }).click();
  await visiblePage(2);
  assert.match(await page.locator('.study-original').innerText(), /If the pump stops/);
  assert.equal((await workspace(imported.id)).notes[0].page, 1);
  await page.getByRole('button', { name: '← 이전 구간', exact: true }).first().click();
  await visiblePage(1);
  // Existing saved document: add only a synthetic saved draft while closed.
  await app.close(); app = null;
  const store = new LibraryStore(join(data, 'library.json')); await store.load();
  try {
    await store.update(library => ({ ...library, documents: library.documents.map(doc => doc.id !== imported.id ? doc : { ...doc, translations: { 'unit-0': { ko: {
      sourceText: doc.units[0].text, text: '저수지 A에서 탱크 B로 물을 보냅니다.', targetLanguage: 'ko', model: 'fixture',
      identity: { providerId: 'ollama', connectionId: 'fixture-endpoint', upstreamModelId: 'fixture', modelFingerprint: 'fixture-digest', responseLanguage: 'ko', promptRevision: 7 },
      createdAt: doc.createdAt,
    } } } }) }));
  } finally { store.close(); }
  await launch();
  const savedDocument = (await state()).library.documents.find(doc => doc.id === imported.id);
  const savedWorkspace = await workspace(imported.id);
  assert.equal((await state()).documents.find(doc => doc.id === imported.id).folderId, folder.id);
  await page.getByRole('button', { name: '이어하기', exact: true }).click();
  await visiblePage(1);
  await page.getByRole('button', { name: '번역', exact: true }).first().click();
  await visiblePage(1);
  assert.equal(await page.locator('.pdf-reader').count(), 1, 'Hidden study mode must not mount a duplicate reader');
  await page.locator('.translation-saved > summary').click();
  assert.match(await page.locator('.translation-current').innerText(), /저수지 A에서 탱크 B/);
  await snapshot('translation');
  await page.getByRole('button', { name: '학습', exact: true }).click();
  await visiblePage(1);
  assert.deepEqual((await state()).library.documents.find(doc => doc.id === imported.id), savedDocument);
  assert.deepEqual(await workspace(imported.id), savedWorkspace);
  assert.deepEqual(await readFile(pdfPath), pdfBytes);
  // Missing asset: show a recoverable error and keep source and saved records intact.
  await app.close(); app = null;
  await rename(pdfPath, pdfPath + '.held');
  try {
    await launch();
    await page.getByRole('button', { name: '이어하기', exact: true }).click();
    await reader().getByRole('alert').waitFor();
    assert.match(await reader().getByRole('alert').innerText(), /PDF 페이지를 열지 못했습니다/);
    assert.match(await page.locator('.study-original').innerText(), /Water moves/);
    await page.screenshot({ path: join(output, 'missing-original.png') });
  } finally { await rename(pdfPath + '.held', pdfPath); }
  await reader().getByRole('button', { name: '페이지 다시 열기', exact: true }).click();
  await visiblePage(1);
  assert.deepEqual((await state()).library.documents.find(doc => doc.id === imported.id), savedDocument);
  assert.deepEqual(await workspace(imported.id), savedWorkspace);
  await page.evaluate(() => window.swallow.setLanguagePreferences({ uiLocale: 'en', responseLanguage: 'ko' }));
  await page.getByText('Figures for this passage · PDF page 1', { exact: true }).waitFor();
  await page.evaluate(() => window.swallow.setLanguagePreferences({ uiLocale: 'ko', responseLanguage: 'ko' }));
  await page.setViewportSize({ width: 780, height: 850 });
  await visiblePage(1); await snapshot('narrow');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Multi-passage page: browsing another page then moving a small passage must reset.
  await importPdf('long.pdf');
  await visiblePage(1);
  const longId = (await state()).library.activeDocumentId;
  const first = (await workspace(longId)).session;
  await reader().getByRole('button', { name: '다음 쪽', exact: true }).click();
  await visiblePage(2);
  await page.locator('.study-pdf > summary').click();
  await nextPassage(); await visiblePage(1);
  const second = (await workspace(longId)).session;
  assert.equal(second.unitId, first.unitId);
  assert.equal(second.passageIndex, first.passageIndex + 1);
  await reader().getByRole('button', { name: '다음 쪽', exact: true }).click();
  await visiblePage(2);
  await page.getByRole('button', { name: '번역', exact: true }).first().click();
  await visiblePage(1); await nextPassage(); await visiblePage(1);
  await page.getByRole('button', { name: '학습', exact: true }).click();
  await visiblePage(1);
  await importPdf('scan.pdf'); await visiblePage(1); await snapshot('scan');
  const scanState = await state();
  assert.equal(scanState.library.documents.find(doc => doc.id === scanState.library.activeDocumentId)?.pdf.pages[0].method, 'ocr');
  await importPdf('blank.pdf', false);
  await page.getByRole('button', { name: '번역', exact: true }).first().click();
  await visiblePage(1);
  assert.match(await reader().innerText(), /텍스트를 찾지 못했습니다/);
  assert.equal(await page.getByRole('button', { name: '현재 읽기 구간 초안 만들기', exact: true }).isDisabled(), true);
  await page.getByRole('button', { name: '학습', exact: true }).click();
  await page.getByRole('button', { name: '공부 시작', exact: true }).click();
  await visiblePage(1); await snapshot('blank');
  // AppState.library contains the active document; reopen before comparing its content.
  await page.evaluate(id => window.swallow.study({ type: 'select-document', documentId: id }), imported.id);
  const finalState = await state();
  assert.deepEqual(finalState.library.documents.find(doc => doc.id === imported.id), savedDocument);
  assert.equal(finalState.documents.find(doc => doc.id === imported.id).folderId, folder.id);
  assert.deepEqual(await workspace(imported.id), savedWorkspace);
  assert.deepEqual(await readFile(pdfPath), pdfBytes);
  assert.deepEqual(errors, []);
  await writeFile(join(output, 'result.json'), JSON.stringify({ passed: true, data, defaultFigures: true, pageAndPassageNavigation: true, samePagePassageReset: true, translationAndRecall: true, zoomAndKeyboard: true, restartPreservesDocumentWorkspaceFolderAndPdf: true, missingAssetRetry: true, scanAndEmpty: true, narrowAndEnglish: true, rendererErrors: errors }, null, 2));
  console.log('PDF passage UI passed: ' + data);
} catch (error) {
  if (page) await writeFile(join(output, 'failure-aria.txt'), await page.locator('body').ariaSnapshot()).catch(() => {});
  throw error;
} finally { await app?.close(); }
