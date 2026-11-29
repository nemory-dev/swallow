import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const modulePath = process.env.SWALLOW_PLAYWRIGHT_MODULE;
const { _electron: electron } = await import(modulePath ? pathToFileURL(modulePath).href : 'playwright');
const packagedApp = process.argv[2];
if (packagedApp) assert.ok(isAbsolute(packagedApp) && (packagedApp.endsWith('.app') || /[\\/]Swallow\.exe$/i.test(packagedApp)));
const executablePath = packagedApp ? (packagedApp.endsWith('.app') ? join(packagedApp, 'Contents/MacOS/Swallow') : packagedApp) : (await import('electron')).default;
const data = process.env.SWALLOW_TEST_OUTPUT || await mkdtemp(join(tmpdir(), 'swallow-source-search-ui-'));
assert.ok(isAbsolute(data)); await mkdir(data, { recursive: true });
const screenshots = join(data, 'screenshots'); await mkdir(screenshots);
const errors = [];
let app;
async function launch() {
  const env = { ...process.env, SWALLOW_DATA_DIR: data }; delete env.SWALLOW_DEV_URL; delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ executablePath, args: packagedApp ? [] : ['.'], cwd: packagedApp ? dirname(executablePath) : root, env, timeout: 30000 });
  const page = await app.firstWindow(); page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  await page.waitForFunction(() => window.swallow?.getState().then(state => !!state.language));
  await page.evaluate(() => window.swallow.setLanguagePreferences({ uiLocale: 'ko', responseLanguage: 'ko' }));
  // Only this test process intercepts the transport and browser. Production code has no mock flag.
  await app.evaluate(async ({ shell, app, safeStorage }) => {
    // Synthetic protection in this test process only: never touches OS credentials.
    safeStorage.isAsyncEncryptionAvailable = async () => true;
    safeStorage.encryptStringAsync = async text => Buffer.from('synthetic:' + Buffer.from(text).toString('base64'));
    safeStorage.decryptStringAsync = async bytes => ({ result: Buffer.from(bytes.toString().slice(10), 'base64').toString() });
    const root = app.getAppPath();
    const require = process.getBuiltinModule('module').createRequire(root + '/package.json');
    const { generateKeyPairSync } = require('node:crypto');
    const { SignJWT } = require('jose');
    const { ChatGPTTransport } = require(root + '/dist-electron/electron/chatgpt-auth.js');
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const calls = []; let authorize;
    globalThis.swallowChatGPTTest = { calls, wait: false, deny: false, modelStatus: 200, usage: [], mode: 'search', sources: [] };
    shell.openExternal = async raw => {
      const url = new URL(raw);
      if (url.href === 'https://chatgpt.com/settings/usage') { globalThis.swallowChatGPTTest.usage.push(raw); return; }
      if (url.origin === 'https://example.com') { globalThis.swallowChatGPTTest.sources.push(raw); return; }
      if (url.origin !== 'https://auth.openai.com') throw new Error('Unexpected external URL');
      authorize = url;
      if (globalThis.swallowChatGPTTest.wait) return;
      const callback = new URL(url.searchParams.get('redirect_uri'));
      callback.searchParams.set('state', url.searchParams.get('state'));
      callback.searchParams.set('client_id', 'oaiapp_ui_fixture');
      if (globalThis.swallowChatGPTTest.deny) callback.searchParams.set('error', 'access_denied');
      else callback.searchParams.set('code', 'UI_CODE');
      await fetch(callback);
    };
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    ChatGPTTransport.prototype.request = async function (url, init = {}, signal) {
      calls.push({ url, body: String(init.body ?? '') });
      if (url.endsWith('/.well-known/openid-configuration')) return json({ issuer: 'https://auth.openai.com', jwks_uri: 'https://auth.openai.com/jwks', revocation_endpoint: 'https://auth.openai.com/revoke' });
      if (url.endsWith('/jwks')) return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'ui', alg: 'RS256' }] });
      if (url.endsWith('/oauth/token')) {
        const id = await new SignJWT({ email: 'ui@example.invalid', nonce: authorize.searchParams.get('nonce') }).setProtectedHeader({ alg: 'RS256', kid: 'ui' }).setIssuer('https://auth.openai.com').setAudience('oaiapp_ui_fixture').setSubject('ui-sub').setIssuedAt().setExpirationTime('1h').sign(privateKey);
        return json({ access_token: 'UI_ACCESS_SECRET', refresh_token: 'UI_REFRESH_SECRET', id_token: id, token_type: 'Bearer', expires_in: 3600, scope: 'openid offline_access resource.invoke chatgpt.tokens.use.direct' });
      }
      if (url.endsWith('/models')) return globalThis.swallowChatGPTTest.modelStatus === 200
        ? json({ models: [{ slug: 'ui-model', display_name: 'UI Model', visibility: 'list' }] })
        : json({ error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'UI_PRIVATE_DETAIL' } }, 429);
      if (url.endsWith('/responses')) {
        const body = JSON.parse(init.body), payload = JSON.parse(body.input.find(item => item.role === 'user').content);
        if (body.tools) {
          const mode = globalThis.swallowChatGPTTest.mode;
          if (mode === 'fail') return json({ error: { code: 'unsupported_tool' } }, 400);
          if (mode === 'hold') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true }));
          const searched = mode !== 'no-search';
          const text = searched ? '본문 근거: 선택한 학습 내용을 먼저 확인합니다.\n외부 근거: 공식 연구를 참고할 수 있습니다. [1]' : '선택한 본문으로 답할 수 있어 외부 검색을 사용하지 않았습니다.';
          const output = [...(searched ? [{ type: 'web_search_call', status: 'completed' }] : []), { type: 'message', role: 'assistant', content: [{ type: 'output_text', text, annotations: searched ? [{ type: 'url_citation', url: 'https://example.com/research', title: '합성 공식 연구', start_index: text.indexOf('[1]'), end_index: text.length }] : [] }] }];
          return new Response([{ type: 'response.output_text.delta', delta: text }, { type: 'response.completed', response: { status: 'completed', output } }].map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''), { headers: { 'content-type': 'text/event-stream' } });
        }
        const result = body.text?.format.schema.properties.verdict
          ? { reason: 'Synthetic quality check', verdict: 'pass' }
          : { overview: 'ChatGPT 합성 응답으로 연결 흐름을 확인합니다.', keyPoints: [{ title: '원문 근거', explanation: '자료에서 확인한 내용을 살펴보세요.', quote: payload.source.slice(0, 25) }], question: '어떤 내용을 배웠나요?' };
        const events = [{ type: 'response.output_text.delta', delta: JSON.stringify(result) }, { type: 'response.completed', response: { status: 'completed' } }];
        return new Response(new TextEncoder().encode(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join('')));
      }
      if (url.endsWith('/revoke')) return new Response(null, { status: 200 });
      throw new Error('Unexpected transport URL');
    };
  });
  return page;
}

try {
  let page = await launch();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator('.account-toggle').click();
  await page.locator('.chatgpt-consent input').check();
  await page.getByRole('button', { name: 'Continue with ChatGPT', exact: true }).click();
  await page.getByRole('button', { name: '확인했어요', exact: true }).click();
  await page.getByRole('button', { name: '연결 패널 닫기', exact: true }).click();
  await page.getByRole('button', { name: '짧은 예제 문서로 시작하기 →', exact: true }).click();
  const state = () => page.evaluate(() => window.swallow.getState());
  let current = await state(); const model = current.models.find(value => value.providerId === 'chatgpt').slug;
  await page.evaluate(model => window.swallow.study({ type: 'select-model', model }), model);
  await page.getByRole('button', { name: '공부 시작', exact: true }).click();
  const id = (await state()).library.activeDocumentId;
  const before = (await state()).library.documents.find(value => value.id === id);
  await page.getByRole('button', { name: '현재 구간에 질문', exact: true }).click();
  const question = page.getByRole('textbox', { name: '선택한 내용에 대한 질문', exact: true });
  const search = page.getByRole('checkbox', { name: '외부 검색 허용 · 이번 질문만', exact: true });
  assert.equal(await search.isChecked(), false);
  await question.fill('본문과 관련된 최근 연구도 설명해 주세요.');
  await search.check();
  await page.getByRole('button', { name: '질문 보내기', exact: true }).click();
  await page.locator('.question-result .question-citation').waitFor();
  assert.equal(await search.isChecked(), false);
  assert.deepEqual((await state()).library.documents.find(value => value.id === id), before);
  const calls = await app.evaluate(() => globalThis.swallowChatGPTTest.calls.filter(call => call.url.endsWith('/responses')));
  assert.equal(calls.length, 1);
  const sent = JSON.parse(calls[0].body);
  assert.deepEqual(sent.tools, [{ type: 'web_search' }]);
  assert.deepEqual(Object.keys(JSON.parse(sent.input[1].content)).sort(), ['source', 'sourceQuestion']);
  await page.locator('.question-result .question-citation').click();
  assert.deepEqual(await app.evaluate(() => globalThis.swallowChatGPTTest.sources), ['https://example.com/research']);
  await page.getByRole('button', { name: '질문·답변 보관', exact: true }).click();
  await page.getByRole('button', { name: '질문 노트에 보관됨', exact: true }).waitFor();
  const saved = (await state()).library.documents.find(value => value.id === id);
  assert.deepEqual({ ...saved, questionNotes: undefined }, { ...before, questionNotes: undefined });
  assert.equal(saved.questionNotes[0].search.searched, true);
  await page.screenshot({ path: join(screenshots, 'search-citations.png') });
  await question.fill('실패해도 입력과 기존 노트를 유지하나요?'); await search.check();
  await app.evaluate(() => { globalThis.swallowChatGPTTest.mode = 'fail'; });
  await page.getByRole('button', { name: '질문 보내기', exact: true }).click();
  await page.locator('.source-questions [role="alert"]').waitFor();
  assert.match(await question.inputValue(), /실패해도/);
  assert.equal((await state()).chatgpt.status, 'ready');
  assert.deepEqual((await state()).library.documents.find(value => value.id === id), saved);
  await app.evaluate(() => { globalThis.swallowChatGPTTest.mode = 'hold'; }); await search.check();
  await page.getByRole('button', { name: '질문 보내기', exact: true }).click();
  await page.getByText('본문과 외부 근거를 확인하는 중…', { exact: true }).waitFor();
  await page.locator('.source-questions').getByRole('button', { name: 'AI 요청 취소', exact: true }).click();
  await page.waitForFunction(() => window.swallow.getState().then(value => !value.busy));
  await page.locator('.source-questions [role="alert"]').waitFor();
  assert.equal(await page.locator('.source-questions [role="alert"]').count(), 1);
  assert.deepEqual((await state()).library.documents.find(value => value.id === id), saved);
  await app.evaluate(() => { globalThis.swallowChatGPTTest.mode = 'no-search'; }); await search.check();
  await page.getByRole('button', { name: '질문 보내기', exact: true }).click();
  await page.getByText('외부 검색 허용 · 이번 답변에서는 검색이 실행되지 않았습니다.', { exact: true }).waitFor();
  assert.equal(await page.locator('.question-result .question-citation').count(), 0);
  await question.fill('이 문장만 설명해 주세요.');
  assert.equal(await search.isChecked(), false);
  await page.getByRole('button', { name: '질문 보내기', exact: true }).click();
  await page.locator('.question-result').waitFor();
  const sourceOnly = await app.evaluate(() => globalThis.swallowChatGPTTest.calls.filter(call => call.url.endsWith('/responses')).slice(-2));
  assert.equal(sourceOnly.length, 2); for (const call of sourceOnly) assert.equal(JSON.parse(call.body).tools, undefined);
  await app.close(); app = null;
  page = await launch(); await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: '질문 노트', exact: true }).click();
  await page.locator('.saved-question summary').click();
  await page.locator('.saved-question .question-citation').waitFor();
  assert.deepEqual((await state()).library.documents.find(value => value.id === id), saved);
  assert.equal((await app.evaluate(() => globalThis.swallowChatGPTTest.calls)).length, 0);
  await page.evaluate(() => window.swallow.setLanguagePreferences({ uiLocale: 'en', responseLanguage: 'en' }));
  await page.getByText(/Web search used ·/).waitFor();
  await page.screenshot({ path: join(screenshots, 'saved-search-english.png') });
  assert.deepEqual(errors, []);
  await writeFile(join(data, 'result.json'), JSON.stringify({ status: 'passed', data, savedQuestions: saved.questionNotes.length, errors }, null, 2));
  console.log(JSON.stringify({ status: 'passed', data }));
} catch (error) {
  if (app) {
    const page = await app.firstWindow();
    await page.screenshot({ path: join(screenshots, 'failure.png') });
    console.error(JSON.stringify({ alerts: await page.getByRole('alert').allTextContents(), data,
      calls: await app.evaluate(() => globalThis.swallowChatGPTTest.calls.filter(call => call.url.endsWith('/responses')).map(call => JSON.parse(call.body))) }));
  }
  throw error;
} finally { if (app) await app.close(); }
