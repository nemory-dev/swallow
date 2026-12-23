// Isolated local fixtures only; no user library, account or AI requests.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { _electron as electron } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const packagedApp = process.argv.find(arg => arg.endsWith('.app'));
const data = await mkdtemp(join(tmpdir(), 'swallow-folder-controls-'));
const output = process.env.SWALLOW_FOLDER_OUTPUT || join(root, 'artifacts/folder-controls-2026-12-02');
await mkdir(output, { recursive: true });
const errors = [];
let app, page;
const state = () => page.evaluate(() => window.swallow.getState());
const importDialog = () => page.getByRole('dialog', { name: '파일 가져오기', exact: true });
async function launch() {
  const env = { ...process.env, SWALLOW_DATA_DIR: data }; delete env.SWALLOW_DEV_URL;
  app = await electron.launch({ executablePath: packagedApp ? join(packagedApp, 'Contents/MacOS/Swallow') : electronPath, args: packagedApp ? [] : ['.'], cwd: root, env });
  page = await app.firstWindow(); page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await page.locator('.add-button').waitFor();
  await page.setViewportSize({ width: 1440, height: 1000 });
}
async function chooseFile(path) {
  await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: !path, filePaths: path ? [path] : [] }); }, path);
  await importDialog().getByRole('button', { name: '파일 선택', exact: true }).click();
}
async function waitForFolder(id, folderId) {
  await page.waitForFunction(async ({ id, folderId }) => (await window.swallow.getState()).documents.find(doc => doc.id === id)?.folderId === folderId, { id, folderId });
}
function executeSql(sql) {
  const db = new DatabaseSync(join(data, 'library.sqlite'));
  try { db.exec(sql); } finally { db.close(); }
}
try {
  await launch();
  await page.getByRole('button', { name: '자료 목록 접기', exact: true }).click();
  assert.equal(await page.locator('#library-panel').isVisible(), false);
  await page.getByRole('button', { name: '자료 목록 펼치기', exact: true }).click();
  assert.equal(await page.locator('#library-panel').isVisible(), true);
  // The empty workspace entry also opens the folder chooser. Cancel makes no document.
  await page.getByRole('button', { name: '내 자료 열기', exact: true }).click();
  await page.getByRole('button', { name: 'PDF·텍스트 파일 가져오기', exact: true }).click();
  assert.equal(await importDialog().getByLabel('학습 폴더', { exact: true }).inputValue(), '');
  await importDialog().getByText(/아직 학습 폴더가 없습니다/).waitFor();
  await importDialog().getByRole('button', { name: '취소', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'PDF·텍스트 파일 가져오기', exact: true }).evaluate(element => element === document.activeElement), true, 'Cancel restores focus to the import button');
  await page.keyboard.press('Escape');
  assert.equal((await state()).documents.length, 0);
  const folders = await page.evaluate(async () => [await window.swallow.createFolder('논문'), await window.swallow.createFolder('복습')]);
  await page.getByRole('button', { name: /^파일 가져오기/ }).click();
  await importDialog().getByLabel('학습 폴더', { exact: true }).selectOption(folders[0].id);
  await chooseFile(join(root, 'tests/fixtures/pdf/diagram.pdf'));
  await importDialog().waitFor({ state: 'hidden', timeout: 30000 });
  const pdfId = (await state()).library.activeDocumentId;
  await waitForFolder(pdfId, folders[0].id);
  await page.locator('.study-original').waitFor();
  await page.getByRole('button', { name: '내 말로 답하기', exact: true }).waitFor();
  await page.evaluate(async id => {
    const doc = (await window.swallow.getState()).library.documents.find(doc => doc.id === id);
    await window.swallow.study({ type: 'save-recall', documentId: id, unitId: doc.units[0].id, answer: '보존할 회상 답안' });
  }, pdfId);
  const documentBefore = (await state()).library.documents.find(doc => doc.id === pdfId);
  const workspaceBefore = await page.evaluate(id => window.swallow.getStudyWorkspace(id), pdfId);
  await page.getByRole('button', { name: '전체 자료', exact: true }).click();
  const move = page.getByRole('button', { name: '폴더 변경: diagram', exact: true });
  assert.match(await move.innerText(), /폴더 변경/);
  await move.click();
  const select = page.getByLabel('diagram 폴더로 이동', { exact: true });
  await select.selectOption(folders[1].id); await waitForFolder(pdfId, folders[1].id);
  await select.selectOption(''); await waitForFolder(pdfId, null);
  await select.selectOption(folders[1].id); await waitForFolder(pdfId, folders[1].id);
  assert.deepEqual((await state()).library.documents.find(doc => doc.id === pdfId), documentBefore);
  assert.deepEqual(await page.evaluate(id => window.swallow.getStudyWorkspace(id), pdfId), workspaceBefore);
  await page.screenshot({ path: join(output, 'folders.png') });
  // A real SQLite failure must leave both the source folder and document intact.
  executeSql("CREATE TRIGGER block_folder_move BEFORE DELETE ON document_folders BEGIN SELECT RAISE(ABORT,'test failure'); END;");
  await select.selectOption(folders[0].id);
  await page.locator('.notice-bar[role="alert"]').waitFor();
  await waitForFolder(pdfId, folders[1].id);
  assert.equal(await select.inputValue(), folders[1].id);
  assert.deepEqual((await state()).library.documents.find(doc => doc.id === pdfId), documentBefore);
  executeSql('DROP TRIGGER block_folder_move');
  await app.close(); app = null; await launch();
  await waitForFolder(pdfId, folders[1].id);
  assert.deepEqual((await state()).library.documents.find(doc => doc.id === pdfId), documentBefore);
  assert.deepEqual(await page.evaluate(id => window.swallow.getStudyWorkspace(id), pdfId), workspaceBefore);
  // Selected scope supplies the default, but importing into another folder is explicit.
  await page.getByRole('button', { name: '복습', exact: true }).click();
  await page.getByRole('button', { name: /^파일 가져오기/ }).click();
  assert.equal(await importDialog().getByLabel('학습 폴더', { exact: true }).inputValue(), folders[1].id);
  await importDialog().getByLabel('학습 폴더', { exact: true }).selectOption(folders[0].id);
  await chooseFile(null); await importDialog().waitFor({ state: 'hidden' });
  assert.equal((await state()).documents.length, 1);
  assert.equal(await page.getByRole('button', { name: '복습', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: /^파일 가져오기/ }).click();
  await chooseFile(join(data, 'missing.pdf'));
  await importDialog().getByRole('alert').waitFor();
  assert.equal((await state()).documents.length, 1);
  await page.screenshot({ path: join(output, 'import-error.png') });
  await importDialog().getByRole('button', { name: '취소', exact: true }).click();
  await page.getByRole('button', { name: /^파일 가져오기/ }).click();
  await importDialog().getByLabel('학습 폴더', { exact: true }).selectOption(folders[0].id);
  await page.evaluate(id => window.swallow.deleteFolder(id), folders[0].id);
  await importDialog().getByRole('alert').filter({ hasText: '선택한 폴더가 삭제되었습니다.' }).waitFor();
  assert.equal(await importDialog().getByRole('button', { name: '파일 선택', exact: true }).isDisabled(), true);
  await importDialog().getByLabel('학습 폴더', { exact: true }).selectOption('');
  const textPath = join(data, '새 자료.md'); await writeFile(textPath, '# 새 자료\n\n텍스트 원문도 폴더를 선택합니다.');
  await chooseFile(textPath); await importDialog().waitFor({ state: 'hidden' });
  await waitForFolder((await state()).library.activeDocumentId, null);
  assert.equal(await page.getByRole('button', { name: '미분류', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.evaluate(() => window.swallow.setLanguagePreferences({ uiLocale: 'en', responseLanguage: 'ko' }));
  await page.getByRole('button', { name: 'Collapse library', exact: true }).click();
  await page.getByRole('button', { name: 'Expand library', exact: true }).click();
  await page.getByRole('button', { name: /^Import file/ }).click();
  await page.getByRole('dialog', { name: 'Import file', exact: true }).getByLabel('Study folders', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.swallow.setLanguagePreferences({ uiLocale: 'ko', responseLanguage: 'ko' }));
  await page.setViewportSize({ width: 780, height: 850 });
  await page.getByRole('button', { name: '자료 목록 펼치기', exact: true }).click();
  await page.getByRole('button', { name: /^파일 가져오기/ }).click();
  await importDialog().waitFor(); await page.keyboard.press('Escape');
  await importDialog().waitFor({ state: 'hidden' }); await page.keyboard.press('Escape');
  await page.locator('#library-panel').waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
  await writeFile(join(output, 'result.json'), JSON.stringify({ passed: true, data, pdfId, importFolderSelection: true, moveAndUnfile: true, preservedDocumentAndStudy: true, failedMovePreserved: true, restart: true, importCancellationAndFailure: true, deletedFolderRecovery: true, locales: ['ko', 'en'], narrowKeyboard: true }, null, 2));
  console.log('Folder controls UI passed: ' + data);
} catch (error) {
  if (page) await writeFile(join(output, 'failure-aria.txt'), await page.locator('body').ariaSnapshot()).catch(() => {});
  await page?.screenshot({ path: join(output, 'failure.png') }).catch(() => {}); throw error;
} finally { await app?.close(); }
