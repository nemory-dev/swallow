import electronPath from 'electron';
import { _electron as electron } from 'playwright';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('..',import.meta.url));
const data=await mkdtemp(join(tmpdir(),'swallow-share-ui-'));
const output=process.env.SWALLOW_SHARE_OUTPUT || join(data,'verification');
await mkdir(output,{recursive:true});
const live=process.env.SWALLOW_SHARE_URL;
const url=live || 'https://chatgpt.com/s/t_synthetic_response';
const svgImage='data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="80"><rect x="1" y="1" width="238" height="78" fill="white" stroke="black"/><text x="20" y="45" font-size="20">Docker CLI → Engine</text></svg>').toString('base64');
const yamlCode='services:\n  api:\n    image: example\n\n  worker:\n    environment:\n'+Array.from({length:80},(_,i)=>`      CONFIG_${i}: "preserve indentation ${i}"`).join('\n');
const fixture=`<!doctype html><html><head><style>body{font:16px/1.6 system-ui;background:white;color:#202020} [data-response-body]{width:700px} .flow{border:2px solid #245780;border-radius:12px;padding:20px;display:flex;gap:24px;align-items:center} .box{padding:20px;border:1px solid #333;background:#e3f1ff} table{border-collapse:collapse;width:100%} td,th{border:1px solid #333;padding:12px}.contents{display:contents}.code-panel{border:1px solid #aaa;border-radius:12px;background:#f5f5f5;padding:16px}pre{white-space:pre;font:14px/1.5 monospace}</style></head><body><nav>주변 메뉴</nav><div data-content-search-unit-key="chat:0:user"><div data-response-body="question">가져오면 안 되는 사용자 질문</div></div><div data-content-search-unit-key="chat:1:assistant"><div data-response-body="old"><p>이전 응답은 가져오지 않습니다.</p></div></div><div data-content-search-unit-key="chat:2:assistant"><div data-response-body="final"><h1>최종 학습 정리</h1><p>선택한 최종 응답에서 표와 도식의 모양 및 내용을 보존합니다.</p><div class="flow"><div class="box">Jenkins</div><svg width="48" height="24" viewBox="0 0 48 24"><title>연결</title><path d="M 0 12 L 44 12 L 34 2 M 44 12 L 34 22" fill="none" stroke="#245780" stroke-width="3"/></svg><div class="box">Docker Engine</div></div><img src="${svgImage}" alt="Docker CLI to Engine" /><table><tr><th colspan="2">구성 요소</th></tr><tr><td>Jenkins</td><td>빌드 및 배포</td></tr></table><p>코드 앞 설명</p><div class="contents"><div class="contents"><div class="code-panel"><div>YAML</div><button>복사 UI</button><pre><code>${yamlCode}</code></pre></div></div></div><div class="contents"><div class="code-panel"><pre><code>deploy/
  config.yaml

  logs/</code></pre></div></div><p>코드 뒤 설명</p><p id="late">로딩 중</p></div></div><script>setTimeout(()=>{document.getElementById('late').textContent='마지막 학습 요약까지 보존합니다.'},2200)</script></body></html>`;
const errors=[];
async function launch(){const app=await electron.launch({executablePath:electronPath,args:['.'],cwd:root,env:{...process.env,SWALLOW_DATA_DIR:data}});const page=await app.firstWindow();page.on('pageerror',e=>errors.push(e.message));await page.locator('.add-button').waitFor();return {app,page};}
let savedId, expected;
const diagramText=live?'GitLab Server':'Docker Engine';
let {app,page}=await launch();
try {
  if(!live) await app.evaluate(async({session})=>{await session.fromPartition('swallow-public-share',{cache:false}).protocol.handle('https',()=>new Response('<html><body>이 공유된 메시지는 삭제되어 더 이상 볼 수 없습니다.</body></html>',{headers:{'Content-Type':'text/html; charset=utf-8'}}));});
  await page.locator('.add-button').click();
  await page.getByRole('textbox',{name:'링크 또는 원문',exact:true}).fill(url);
  await page.getByRole('button',{name:'본문 가져오기',exact:true}).click();
  if(!live){
    await page.getByRole('alert').filter({hasText:'공유 메시지가 삭제'}).waitFor({timeout:10000});
    assert.equal(await page.locator('.source-input').inputValue(),url);
    await app.evaluate(async({session},html)=>{const isolated=session.fromPartition('swallow-public-share',{cache:false});isolated.protocol.unhandle('https');await isolated.protocol.handle('https',()=>new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}}));},fixture);
    await page.getByRole('button',{name:'본문 가져오기',exact:true}).click();
    await page.getByRole('combobox',{name:'가져올 응답',exact:true}).waitFor({timeout:65000});
    assert.equal(await page.locator('.source-input').inputValue(),'');
    // A different link must drop the previous origin and its response choices.
    await page.locator('.source-input').fill('https://example.com/other');
    assert.equal(await page.getByRole('combobox',{name:'가져올 응답',exact:true}).count(),0);
    assert.equal(await page.locator('.imported-source').count(),0);
    await page.locator('.source-input').fill(url);
    await page.getByRole('button',{name:'본문 가져오기',exact:true}).click();
    await page.getByRole('combobox',{name:'가져올 응답',exact:true}).waitFor({timeout:65000});
    await page.getByRole('combobox',{name:'가져올 응답',exact:true}).selectOption('final');
  }
  await page.locator('.shared-source-preview').waitFor({timeout:65000});
  expected=await page.locator('.source-input').inputValue();
  if(live){assert.match(expected,/CodeTrace CI\/CD/);assert.match(expected,/PART 12/);}else{
    assert.doesNotMatch(expected,/사용자 질문|이전 응답|복사 UI|로딩 중/);
    for(const text of ['Jenkins','Docker Engine','코드 앞 설명','코드 뒤 설명','마지막 학습 요약'])assert.ok(expected.includes(text));
  }
  await page.locator('.shared-source-preview > summary').click();
  await page.locator('.shared-source-preview .web-source-rich').filter({hasText:diagramText}).first().locator('.rich-source-expand').click();
  await page.locator('.rich-source-dialog[open]').waitFor();
  assert.equal((await page.evaluate(()=>window.swallow.getState())).library.documents.length,0,'확대는 저장을 실행하지 않는다');
  await page.screenshot({path:join(output,'preview-expanded.png')});
  await page.locator('.rich-source-dialog[open]').getByRole('button',{name:'닫기',exact:true}).click();
  assert.equal((await page.evaluate(()=>window.swallow.getState())).library.documents.length,0);
  await page.locator('.document-dialog .dialog-footer .primary-button').click();
  await page.locator('.document-dialog:has(.source-input)').waitFor({state:'detached'});
  const state=await page.evaluate(()=>window.swallow.getState());
  const doc=state.library.documents.find(d=>d.source===expected);assert.ok(doc);savedId=doc.id;
  const countTag=(node,tag)=>typeof node==='string'?0:(node.tag===tag?1:0)+node.children.reduce((n,c)=>n+countTag(c,tag),0);
  const tables=doc.webBlocks.reduce((n,b)=>n+(b.kind==='rich'?countTag(b.tree,'table'):b.kind==='table'?1:0),0);
  const svg=doc.webBlocks.reduce((n,b)=>n+(b.kind==='rich'?countTag(b.tree,'svg'):0),0);
  const codeBoxes=doc.webBlocks.filter(b=>b.kind==='rich'&&countTag(b.tree,'pre'));
  assert.ok(live?codeBoxes.length>50:codeBoxes.length===2,`코드 박스 ${codeBoxes.length}`);
  const images=doc.webBlocks.reduce((n,b)=>n+(b.kind==='rich'?countTag(b.tree,'img'):b.kind==='image'?1:0),0);
  assert.equal(images,live?13:1);assert.doesNotMatch(doc.source,/\[Image unavailable\]/);
  assert.equal(tables,live?25:1);assert.ok(svg>0);
  await page.getByRole('button',{name:'길게 읽기',exact:true}).click();
  await page.setViewportSize({width:1460,height:2100});
  await page.locator('.reading-pane .web-source-rich').filter({hasText:diagramText}).first().locator('.rich-source-expand').click();
  await page.locator('.rich-source-dialog[open]').waitFor();
  assert.ok((await page.locator('.rich-source-dialog[open]').innerText()).includes(diagramText));
  await page.locator('.rich-source-dialog[open] .rich-source-canvas').screenshot({path:join(output,'saved-diagram.png')});
  await page.locator('.rich-source-dialog[open]').getByRole('button',{name:'닫기',exact:true}).click();
  const firstTable=doc.webBlocks.find(b=>b.kind==='rich'&&countTag(b.tree,'table'));
  const tableUnit=doc.units.findIndex(u=>u.start<=firstTable.start&&u.end>firstTable.start);
  await page.evaluate(({id,position})=>window.swallow.study({type:'select-unit',documentId:id,position}),{id:doc.id,position:tableUnit});
  await page.locator('.reading-pane .web-source-rich').filter({has:page.locator('table')}).first().locator('.rich-source-expand').click();
  await page.locator('.rich-source-dialog[open] table').waitFor();
  await page.locator('.rich-source-dialog[open] table').screenshot({path:join(output,'saved-table.png')});
  await page.locator('.rich-source-dialog[open]').getByRole('button',{name:'닫기',exact:true}).click();
  const imageBlock=doc.webBlocks.find(b=>b.kind==='rich'&&countTag(b.tree,'img'));
  const imageUnit=doc.units.findIndex(u=>u.start<=imageBlock.start&&u.end>imageBlock.start);
  await page.evaluate(({id,position})=>window.swallow.study({type:'select-unit',documentId:id,position}),{id:doc.id,position:imageUnit});
  await page.locator('.reading-pane img[src^="data:image/png"]').first().screenshot({path:join(output,'saved-svg-image.png')});
  const codeBlock=codeBoxes[0];
  const codeUnit=doc.units.findIndex(u=>u.start<=codeBlock.start&&u.end>codeBlock.start);
  await page.evaluate(({id,position})=>window.swallow.study({type:'select-unit',documentId:id,position}),{id:doc.id,position:codeUnit});
  const expectedCode=live?'api:\n  build:\n    context: ../../apps/api\n\nworker:\n  build:\n    context: ../../apps/api\n  command: ["python", "-m", "celery", "..."]':yamlCode;
  assert.equal(await page.locator('.reading-pane pre code').first().textContent(),expectedCode);
  await page.locator('.reading-pane .web-source-rich').filter({has:page.locator('pre')}).first().screenshot({path:join(output,'saved-code.png')});
  if(!live){
    assert.ok(codeBlock.end>doc.units[codeUnit].end,'긴 코드 박스가 읽기 구간 경계를 지난다');
    await page.evaluate(({id,position})=>window.swallow.study({type:'select-unit',documentId:id,position}),{id:doc.id,position:codeUnit+1});
    assert.equal(await page.locator('.reading-pane pre code').first().textContent(),expectedCode,'다음 구간에서도 코드 전체와 들여쓰기를 유지한다');
  }
  await page.evaluate(id=>window.swallow.study({type:'select-unit',documentId:id,position:0}),doc.id);
  await writeFile(join(output,'result.json'),JSON.stringify({kind:live?'live':'synthetic',title:doc.title,characters:doc.source.length,blocks:doc.webBlocks.length,tables,svg,images,codeBoxes:codeBoxes.length,data,errors},null,2));
  await writeFile(join(output,'document.json'),JSON.stringify(doc));
}finally{await app.close();}
({app,page}=await launch());
try{
  await app.evaluate(({session})=>{session.defaultSession.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(_d,cb)=>cb({cancel:true}));});
  const state=await page.evaluate(()=>window.swallow.getState());const doc=state.library.documents.find(d=>d.id===savedId);
  assert.equal(doc.source,expected);assert.ok(doc.webBlocks.length);
  await page.getByRole('button',{name:'길게 읽기',exact:true}).click();
  await page.locator('.reading-pane .web-source-rich').filter({hasText:diagramText}).first().locator('.rich-source-expand').click();await page.locator('.rich-source-dialog[open]').waitFor();
  await page.screenshot({path:join(output,'offline-restored.png')});
  assert.equal(errors.length,0,JSON.stringify(errors));
  console.log(JSON.stringify({status:'passed',mode:live?'live':'synthetic',checks:['response selection','late content','table and SVG preservation','preview does not save','save','restart','offline original view'],output,data}));
}finally{await app.close();}
