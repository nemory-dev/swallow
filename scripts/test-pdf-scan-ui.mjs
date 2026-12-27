// Imports a synthetic image-only book through the real helper and OCR, then checks reading and figure questions.
// Usage: node scripts/test-pdf-scan-ui.mjs [absolute path to a packaged .app]. No real AI service or account is used.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const modulePath = process.env.SWALLOW_PLAYWRIGHT_MODULE;
const { _electron: electron } = await import(modulePath ? pathToFileURL(modulePath).href : 'playwright');
const packaged = process.argv[2];
if (packaged) assert.ok(isAbsolute(packaged) && packaged.endsWith('.app'));
const executablePath = packaged ? join(packaged, 'Contents/MacOS/Swallow') : (await import('electron')).default;
const data = await mkdtemp(join(tmpdir(), 'swallow-scan-ui-')), screenshots = join(data, 'screenshots'); await mkdir(screenshots);
const errors = [], chats = []; let vision = true, app;
const server = createServer(async (req, res) => {
  let raw = ''; for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : undefined; res.setHeader('Content-Type', 'application/json');
  if (req.url === '/api/version') res.end('{"version":"0.40.4"}');
  else if (req.url === '/api/tags') res.end(JSON.stringify({ models: [{ name: 'vision:latest', model: 'vision:latest', digest: 'a'.repeat(64), size: 1024, details: { format: 'gguf' } }] }));
  else if (req.url === '/api/show') res.end(JSON.stringify({ capabilities: ['completion', ...(vision ? ['vision'] : [])], details: { format: 'gguf' }, model_info: { 'general.architecture': 'llama', 'llama.context_length': 32768 } }));
  else {
    chats.push(body);
    const content = body.format.properties.verdict ? { reason: 'Synthetic check', verdict: 'pass' } : { overview: '합성 응답으로 그림 질문을 확인합니다.',
      keyPoints: [{ title: '원문 근거', explanation: '자료에서 확인한 내용을 살펴보세요.', quote: JSON.parse(body.messages[1].content).source.slice(0, 12) }], question: '무엇을 배웠나요?' };
    res.end(JSON.stringify({ model: body.model, done: true, done_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(content) } }));
  }
});
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
// Every page is a bitmap, so text can only come from OCR.
const drawBook = `(async () => {
  document.body.style.margin = 0;
  for (let n = 1; n <= 32; n++) {
    const c = document.createElement('canvas'); c.width = 1240; c.height = 1754; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 1240, 1754); g.fillStyle = '#111'; let y = 200;
    const put = (text, size = 30, x = 160, font = 'Apple SD Gothic Neo') => { g.font = size + 'px ' + font; g.fillText(text, x, y); y += size * 1.6; };
    if (n === 1) { put('1.1 스캔한 책을 읽는 방법', 46); y += 30; }
    put('이 쪽의 본문은 글자 인식으로 읽으며 한 줄을 넉넉하게 채우는 긴 설명 문장입니다. 독자는');
    put('원본과 비교하면서 뜻을 확인합니다.'); y += 50;
    if (n <= 5) {
      g.strokeStyle = '#333'; g.lineWidth = 4; g.strokeRect(200, y, 260, 120); g.strokeRect(780, y, 260, 120);
      g.beginPath(); g.moveTo(460, y + 60); g.lineTo(780, y + 60); g.stroke();
      const top = y; y = top + 72; put('입력', 30, 290); y = top + 72; put('출력', 30, 870); y = top + 190;
      put('그림 1-' + n + ' 입력이 출력으로 바뀌는 흐름', 26, 380); y += 60;
    }
    if (n === 2) { put('def double(x):', 28, 200, 'Menlo'); put('    return 2 * x', 28, 200, 'Menlo'); y += 50; }
    put('다음 문단도 같은 방식으로 이어지며 앞의 내용을 다시 설명하는 충분히 긴 문장으로 끝납니다.');
    const img = new Image(); img.src = c.toDataURL('image/jpeg', .85); img.style.cssText = 'display:block;width:210mm;height:296.8mm;break-after:page';
    document.body.append(img); await img.decode();
  }
})()`;
try {
  const env = { ...process.env, SWALLOW_DATA_DIR: data }; delete env.SWALLOW_DEV_URL; delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ executablePath, args: packaged ? [] : ['.'], cwd: packaged ? dirname(executablePath) : root, env, timeout: 30000 });
  const page = await app.firstWindow(); page.setDefaultTimeout(20000); page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.waitForFunction(() => window.swallow?.getState().then(state => !!state.language));
  await page.evaluate(() => window.swallow.setLanguagePreferences({ uiLocale: 'ko', responseLanguage: 'ko' }));
  const book = join(data, 'book.pdf');
  await writeFile(book, Buffer.from(await app.evaluate(async ({ BrowserWindow }, script) => {
    const win = new BrowserWindow({ show: false });
    try { await win.loadURL('data:text/html,<body></body>'); await win.webContents.executeJavaScript(script);
      return (await win.webContents.printToPDF({ pageSize: 'A4', margins: { top: 0, bottom: 0, left: 0, right: 0 }, printBackground: true })).toString('base64'); }
    finally { win.destroy(); }
  }, drawBook), 'base64'));
  await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, book);
  const importBook = async () => {
    await page.getByRole('button', { name: '내 자료 열기', exact: true }).click();
    await page.getByRole('dialog', { name: '학습 자료 추가', exact: true }).getByRole('button', { name: '파일 선택', exact: true }).click();
  };
  await importBook();
  await page.getByText(/\/ 32쪽 · 취소해도/).waitFor();
  await page.screenshot({ path: join(screenshots, 'progress.png') });
  const article = page.locator('.concept-text'); await article.waitFor({ timeout: 120000 });
  const state = () => page.evaluate(() => window.swallow.getState());
  const doc = (await state()).library.documents.find(value => value.pdf);
  assert.equal(doc.pdf.pages.length, 32); assert.ok(doc.pdf.pages.every(value => value.scan && value.method === 'ocr'));
  assert.deepEqual((await readdir(join(data, 'pdf'))).filter(name => name.startsWith('.')), []);
  await article.getByText(/글자 인식에 오류가 있을 수 있습니다/).waitFor();
  assert.match(await article.innerText(), /본문은 글자 인식으로 읽으며/);
  // Four or more source pages in one concept used to exceed the render limit.
  await page.waitForFunction(() => { const all = [...document.querySelectorAll('.concept-text .inline-figure')]; return all.length >= 4 && all.every(f => f.querySelector('button img')); });
  assert.equal(await article.getByRole('alert').count(), 0);
  await page.screenshot({ path: join(screenshots, 'concept.png') });

  // Listening covers the whole concept shown, and its controls stay reachable while scrolling. No audio is played.
  if (process.platform === 'darwin' && (await page.evaluate(() => window.swallow.getSpeechVoices())).length) {
    await app.evaluate(() => {
      const child = process.getBuiltinModule('child_process'), real = child.spawn;
      globalThis.spokenText = []; globalThis.holdSpeech = true;
      child.spawn = (command, args, options) => {
        if (command !== '/usr/bin/say') return real(command, args, options);
        const started = globalThis.holdSpeech ? real('/bin/sleep', ['60'], options) : real('/bin/cat', [], options);
        const end = started.stdin.end.bind(started.stdin);
        started.stdin.end = text => { globalThis.spokenText.push(text); return end(text); };
        return started;
      };
      process.getBuiltinModule('module').syncBuiltinESMExports();
    });
    const listening = page.locator('.study-pane .study-position .listening').first();
    const pause = listening.getByRole('button', { name: '일시정지', exact: true });
    await listening.getByRole('button', { name: '원문 듣기', exact: true }).click(); await pause.waitFor();
    const reader = page.locator('.study-pane');
    await reader.evaluate(el => { el.scrollTop = 1500; });
    assert.ok(await reader.evaluate(el => el.scrollTop) > 1000);
    const inside = async target => { const [box, view] = [await target.boundingBox(), await reader.boundingBox()]; return box.y >= view.y && box.y + box.height <= view.y + view.height; };
    assert.ok(await inside(pause), '스크롤해도 일시정지가 보입니다.');
    // Selecting text while listening must not cover either control.
    const visible = await page.locator('.concept-paragraph').evaluateAll(all => all.findIndex(el => el.getBoundingClientRect().top > 300));
    await page.locator('.concept-paragraph').nth(visible).evaluate(el => { const range = document.createRange(); range.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(range); el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); });
    const askSelected = page.locator('.source-selection-action button').first(); await askSelected.waitFor();
    await page.screenshot({ path: join(screenshots, 'listening.png') });
    // The pinned row, with its 8px backing, sits flush with the pane, also with the tighter padding of a short window.
    for (const height of [720, 1000]) {
      await page.setViewportSize({ width: 1440, height });
      const [row, view] = [await page.locator('.study-position').first().boundingBox(), await reader.boundingBox()];
      assert.ok(Math.abs(row.y - view.y - 8) < 1.5, `고정된 줄의 위치 ${height}: ${row.y - view.y}`);
    }
    const [controls, action] = [await page.locator('.study-position').first().boundingBox(), await askSelected.boundingBox()];
    assert.ok(action.y >= controls.y + controls.height + 7, '선택 질문 버튼이 듣기 버튼을 가리지 않습니다.');
    await page.evaluate(() => getSelection().removeAllRanges());
    await listening.getByRole('button', { name: '듣기 중지', exact: true }).click();
    await app.evaluate(() => { globalThis.holdSpeech = false; globalThis.spokenText = []; });
    await listening.getByRole('button', { name: '원문 듣기', exact: true }).click();
    await page.waitForFunction(async () => (await window.swallow.getSpeechState()).status === 'idle', undefined, { polling: 500, timeout: 60000 });
    assert.equal((await page.evaluate(() => window.swallow.getSpeechState())).error, null);
    const squeeze = text => text.replace(/\s+/g, '');
    const spoken = squeeze((await app.evaluate(() => globalThis.spokenText)).join(''));
    const shown = (await page.locator('.concept-paragraph').allInnerTexts()).map(squeeze);
    assert.ok(shown.length > 3, String(shown.length)); console.log('개념 듣기: 문단 ' + shown.length + '개, ' + shown.join('').length + '자');
    for (const paragraph of shown) assert.ok(spoken.includes(paragraph), '화면의 문단을 모두 읽습니다: ' + paragraph.slice(0, 40));
    await reader.evaluate(el => { el.scrollTop = 0; });
  }

  const scope = page.locator('.concept-tools select'), panel = page.locator('.source-questions');
  const choose = async kind => { const value = await scope.locator('option').evaluateAll((all, kind) => all.find(o => o.value.startsWith(kind))?.value, kind); assert.ok(value, kind); await scope.selectOption(value); await page.locator('.concept-tools').getByRole('button', { name: '이 부분에 질문', exact: true }).click(); };
  const question = page.getByRole('textbox', { name: '선택한 내용에 대한 질문', exact: true }), send = panel.getByRole('button', { name: '질문 보내기', exact: true });
  await page.locator('.account-toggle').click();
  await page.getByRole('spinbutton', { name: 'Ollama 포트', exact: true }).fill(String(server.address().port));
  await page.getByRole('button', { name: '로컬 서버 연결', exact: true }).click();
  await page.waitForFunction(() => window.swallow.getState().then(value => value.ollama?.status === 'ready'));
  await page.getByRole('button', { name: '연결 패널 닫기', exact: true }).click();
  const model = (await state()).models.find(value => value.providerId === 'ollama').slug;
  await page.evaluate(model => window.swallow.study({ type: 'select-model', model }), model);

  // A paragraph has no image.
  await choose('p'); await question.fill('이 문장은 무슨 뜻인가요?');
  await panel.getByText(/이미지·주변 문장·기존 답안은 보내지 않습니다/).waitFor(); await send.click();
  await page.locator('.question-result').waitFor();
  assert.ok(chats.length >= 2 && chats.every(body => body.messages.every(message => !message.images)));
  // Ollama receives only the crop, without another approval.
  chats.length = 0; await choose('f'); await question.fill('화살표는 무엇을 뜻하나요?');
  await panel.getByText(/그림 영역을 Ollama에 보냅니다/).waitFor();
  assert.equal(await panel.getByRole('checkbox', { name: /ChatGPT\(OpenAI\)로 보내기/ }).count(), 0);
  await send.click(); await panel.locator('.question-result').getByText('그림 영역을 함께 보낸 질문입니다.').waitFor();
  assert.ok(chats.length && chats.every(body => body.messages[1].images?.length === 1));
  await writeFile(join(screenshots, 'sent-crop.jpg'), Buffer.from(chats[0].messages[1].images[0], 'base64'));
  await page.screenshot({ path: join(screenshots, 'ollama-figure.png') });
  await panel.getByRole('button', { name: '질문·답변 보관', exact: true }).click();
  await panel.getByRole('button', { name: '질문 노트에 보관됨', exact: true }).waitFor();
  // A model without vision still answers from text and says so.
  vision = false; chats.length = 0; await question.fill('글만으로 답해 주세요.'); await send.click();
  await panel.getByText(/그림을 읽지 못해 글만으로 답했습니다/).waitFor();
  assert.ok(chats.length && chats.every(body => body.messages.every(message => !message.images)));
  const saved = (await state()).library.documents.find(value => value.id === doc.id);
  assert.equal(saved.questionNotes.length, 1); assert.ok(Number.isSafeInteger(saved.questionNotes[0].imageOffset));
  assert.equal(saved.source, doc.source);

  // The IPC boundary itself refuses an unapproved figure for a remote model; the synthetic provider records what would leave.
  await app.evaluate(async ({ app: application, ipcMain }) => {
    const require = process.getBuiltinModule('module').createRequire(application.getAppPath() + '/package.json');
    const { ChatGPTProvider } = require(application.getAppPath() + '/dist-electron/electron/chatgpt.js');
    globalThis.swallowScanTest = { requests: [] };
    const model = { slug: 'chatgpt:synthetic:ui', displayName: 'UI · ChatGPT', providerId: 'chatgpt', connectionId: 'chatgpt:synthetic', upstreamModelId: 'ui' };
    ChatGPTProvider.prototype.refresh = async function () { this.value.models = [model]; this.value.status = 'ready'; this.publish(); };
    ChatGPTProvider.prototype.streamResponse = async function (request) {
      globalThis.swallowScanTest.requests.push({ model: request.model, input: request.input });
      if (request.responseSchema.properties.verdict) return { text: JSON.stringify({ reason: 'Synthetic check', verdict: 'pass' }) };
      const content = request.input[1].content, payload = JSON.parse(typeof content === 'string' ? content : content[0].text);
      return { text: JSON.stringify({ overview: '합성 응답으로 그림 질문을 확인합니다.', keyPoints: [{ title: '원문 근거', explanation: '자료에서 확인한 내용을 살펴보세요.', quote: payload.source.slice(0, 12) }], question: '무엇을 배웠나요?' }) };
    };
  });
  await page.evaluate(() => window.swallow.refreshChatGPT());
  await page.evaluate(() => window.swallow.study({ type: 'select-model', model: 'chatgpt:synthetic:ui' }));
  const sent = () => app.evaluate(() => globalThis.swallowScanTest.requests.splice(0));
  await choose('f'); const approve = panel.getByRole('checkbox', { name: /ChatGPT\(OpenAI\)로 보내기/ });
  await approve.waitFor(); assert.equal(await approve.isChecked(), false);
  await question.fill('승인하지 않은 질문'); await send.click(); await page.locator('.question-result').waitFor();
  assert.doesNotMatch(JSON.stringify(await sent()), /input_image/);
  await approve.check(); await panel.getByText(/그림 영역을 ChatGPT에 보냅니다/).waitFor();
  await page.screenshot({ path: join(screenshots, 'chatgpt-approval.png') });
  await question.fill('승인한 질문'); await send.click(); await panel.locator('.question-result').getByText('그림 영역을 함께 보낸 질문입니다.').waitFor();
  assert.match(JSON.stringify(await sent()), /input_image/);
  assert.equal(await approve.isChecked(), false);
  await question.fill('다음 질문'); await send.click(); await page.locator('.question-result').waitFor();
  assert.doesNotMatch(JSON.stringify(await sent()), /input_image/);
  const refused = await page.evaluate(async input => { try { await window.swallow.askSourceQuestion(input); return 'sent'; } catch (error) { return String(error?.code ?? error?.message ?? error); } },
    (({ documentId, unitId, start, end, quote, imageOffset }) => ({ documentId, unitId, start, end, quote, imageOffset, question: '우회' }))(saved.questionNotes[0]));
  assert.match(refused, /imageConsent|직접 승인/); assert.equal((await sent()).length, 0);

  await page.setViewportSize({ width: 820, height: 900 }); await page.screenshot({ path: join(screenshots, 'narrow.png') });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  console.log('Scan UI passed: real OCR import, resume notice, figures from four pages, Ollama crop, text-only fallback, per-question ChatGPT approval.');
} catch (error) {
  if (app) await (await app.firstWindow()).screenshot({ path: join(screenshots, 'failure.png') }).catch(() => {});
  throw error;
} finally { console.log('Temporary data: ' + data); if (app) await app.close(); server.closeAllConnections(); server.close(); }
