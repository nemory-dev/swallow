import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseHTML } from 'linkedom';
import { captureSharedResponse } from '../electron/shared-response-dom.js';
import { RICH_TAGS, RICH_ATTRIBUTES, RICH_STYLE_PROPERTIES } from '../src/learning/rich-source.js';
import { sharedResponseDocument } from '../electron/shared-response.js';
const url='https://chatgpt.com/s/t_1234567890abcdef';
const options={capture:true,tags:RICH_TAGS,attributes:RICH_ATTRIBUTES,styles:RICH_STYLE_PROPERTIES};
function load(body:string) {
  const {window,document}=parseHTML(`<html><body>${body}</body></html>`);
  Object.defineProperty(document,'readyState',{value:'complete'});
  for(const name of ['document','Node','Element']) vi.stubGlobal(name,name==='document'?document:window[name as 'Node'|'Element']);
  vi.stubGlobal('getComputedStyle',()=>({display:'block',visibility:'visible',color:'rgb(20, 20, 20)',backgroundColor:'rgb(255, 255, 255)'}));
  for(const el of document.querySelectorAll('*')) el.getBoundingClientRect=()=>({width:700,height:100} as DOMRect);
}
afterEach(()=>vi.unstubAllGlobals());
describe('공유 응답의 DOM 경계',()=>{
  it.each([
    '이 공유된 메시지는 삭제되어 더 이상 볼 수 없습니다.',
    'This shared message was deleted and is no longer available.',
  ])('삭제된 공유 페이지를 응답 로딩 대기와 구분한다: %s',message=>{
    load(`<main>${message}</main>`);
    expect(captureSharedResponse({...options,capture:false})).toMatchObject({unavailableReason:'deleted',choices:[],blocks:[]});
  });
  it('학습 본문에 삭제 안내가 인용되어 있어도 가져오기를 차단하지 않는다',()=>{
    load('<div data-message-author-role="assistant"><p>This shared message was deleted and is no longer available.</p></div>');
    expect(captureSharedResponse({...options,capture:false})).not.toHaveProperty('unavailableReason');
  });
  it('반복된 테두리 스타일을 압축해 긴 응답을 기존 크기 제한 안에 보존한다',()=>{
    load(`<div data-message-author-role="assistant"><div>${'<span>학습 내용 </span>'.repeat(5000)}</div></div>`);
    const css:Record<string,string>={display:'block',color:'rgb(20, 20, 20)',border:'1px solid rgb(120, 120, 120)',borderWidth:'1px',borderStyle:'solid',borderColor:'rgb(120, 120, 120)',borderRadius:'8px',margin:'4px',padding:'8px'};
    for(const side of ['Top','Right','Bottom','Left']){
      css[`border${side}`]=css.border!;css[`border${side}Width`]='1px';css[`border${side}Style`]='solid';css[`border${side}Color`]=css.borderColor!;
      css[`margin${side}`]='4px';css[`padding${side}`]='8px';
    }
    for(const corner of ['TopLeft','TopRight','BottomLeft','BottomRight'])css[`border${corner}Radius`]='8px';
    vi.stubGlobal('getComputedStyle',()=>css);
    const result=captureSharedResponse(options);
    const doc=sharedResponseDocument(url,result);
    expect(doc.source.match(/학습 내용/g)).toHaveLength(5000);
    expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThan(3*1024*1024);
    const root=result.blocks[0]!.tree;
    expect(typeof root==='object' && root.style).toMatchObject({border:css.border,borderRadius:'8px',margin:'4px',padding:'8px'});
  });
  it('서로 다른 네 방향 테두리와 개별 여백은 그대로 보존한다',()=>{
    load('<div data-message-author-role="assistant"><div>비대칭 도식</div></div>');
    vi.stubGlobal('getComputedStyle',()=>({display:'block',border:'',borderTop:'1px solid red',borderBottom:'2px dashed blue',margin:'',marginLeft:'7px'}));
    const root=captureSharedResponse(options).blocks[0]!.tree;
    expect(typeof root==='object' && root.style).toMatchObject({borderTop:'1px solid red',borderBottom:'2px dashed blue',marginLeft:'7px'});
  });
  it('페이지 추출 예외를 IPC에서 사라지지 않는 크기 오류 값으로 반환한다',()=>{
    load('<div data-message-author-role="assistant"><div>학습 내용</div></div>');
    vi.stubGlobal('getComputedStyle',()=>{throw new Error('share-size');});
    expect(captureSharedResponse(options)).toMatchObject({failureReason:'size',choices:[],blocks:[]});
  });
  it('SVG 이미지 도식은 실행 가능한 SVG 원문 대신 PNG로 보존한다',()=>{
    load('<div data-message-author-role="assistant"><p>Docker 구조</p><img src="data:image/svg+xml,%3Csvg%3E%3C/svg%3E" alt="Docker 구조도" /></div>');
    const img=document.querySelector('img')!;
    Object.defineProperties(img,{complete:{value:true},naturalWidth:{value:300},naturalHeight:{value:150}});
    const drawImage=vi.fn();const png='data:image/png;base64,iVBORw0KGgo=';
    const create=document.createElement.bind(document);
    vi.spyOn(document,'createElement').mockImplementation(((tag:string)=>tag==='canvas'?{getContext:()=>({drawImage}),toDataURL:()=>png}:create(tag)) as typeof document.createElement);
    const doc=sharedResponseDocument(url,captureSharedResponse(options));
    expect(doc.source).toContain('Docker 구조도');expect(doc.source).not.toContain('[Image unavailable]');
    expect(JSON.stringify(doc.webBlocks)).toContain(png);expect(JSON.stringify(doc.webBlocks)).not.toContain('data:image/svg');
    expect(drawImage).toHaveBeenCalledOnce();
  });
  it('도식 이미지가 아직 로딩 중이면 캡처 완료로 판정하지 않는다',()=>{
    load('<div data-message-author-role="assistant"><img src="data:image/svg+xml,svg" /></div>');
    Object.defineProperty(document.querySelector('img'),'complete',{value:false});
    expect(captureSharedResponse({...options,capture:false}).pending).toBe(true);
  });
  it('직접 포함된 텍스트와 표 뒤의 텍스트 순서를 보존한다',()=>{
    load('<div data-message-author-role="assistant" data-message-id="a">앞 설명<table><tr><td>표 내용</td></tr></table>끝 요약</div>');
    const doc=sharedResponseDocument(url,captureSharedResponse(options));
    expect(doc.source).toMatch(/앞 설명[\s\S]*표 내용[\s\S]*끝 요약/);
  });
  it('새 화면과 기존 화면에서 assistant 본문만 찾고 주변 UI와 사용자 질문을 제외한다',()=>{
    load('<nav>외부 메뉴</nav><div data-content-search-unit-key="chat:0:user"><div data-response-body="user">비공개 질문</div></div><div data-content-search-unit-key="chat:1:assistant"><div data-response-body="reply"><h1>선택 응답</h1><p>학습할 내용</p></div></div><footer>로그인</footer>');
    const doc=sharedResponseDocument(url,captureSharedResponse(options));
    expect(doc.source).toBe('# 선택 응답\n\n학습할 내용');expect(doc.selectedResponseId).toBe('reply');
  });
  it('복수 응답은 선택 전 비어 있고 선택한 응답만 추출한다',()=>{
    load('<div data-message-author-role="assistant" data-message-id="a"><p>이전 응답</p></div><div data-message-author-role="assistant" data-message-id="b"><p>최종 정리</p></div>');
    expect(captureSharedResponse(options).blocks).toEqual([]);
    expect(sharedResponseDocument(url,captureSharedResponse({...options,responseId:'b'})).source).toBe('최종 정리');
  });
  it('코드가 들어 있는 복합 블록의 앞 설명·표·끝 요약을 버리지 않는다',()=>{
    load('<div data-message-author-role="assistant" data-message-id="a"><div><p>앞 설명</p><pre>코드</pre><table><tr><td>표 내용</td></tr></table><p>끝 요약</p></div></div>');
    const doc=sharedResponseDocument(url,captureSharedResponse(options));
    for(const text of ['앞 설명','코드','표 내용','끝 요약'])expect(doc.source).toContain(text);
  });
  it('자체 크기가 없는 contents 래퍼 안의 YAML 박스와 들여쓰기를 보존한다',()=>{
    const code='services:\n  api:\n    image: example\n\n  worker:\n    command: ["python", "-m", "worker"]';
    load(`<div data-message-author-role="assistant"><div class="contents"><div class="contents"><section><div><div>YAML</div></div><button>복사</button><pre><code>${code}</code></pre></section></div></div><p>다음 설명</p></div>`);
    const rect=(x:number,y:number,width:number,height:number)=>({x,y,left:x,top:y,right:x+width,bottom:y+height,width,height} as DOMRect);
    for(const el of document.querySelectorAll('*'))el.getBoundingClientRect=()=>el.className==='contents'?rect(0,0,0,0):rect(20,40,640,180);
    vi.stubGlobal('getComputedStyle',(el:Element)=>({display:el.className==='contents'?'contents':'block',visibility:'visible',whiteSpace:el.localName==='pre'?'pre':'normal',backgroundColor:'rgb(250, 250, 250)'}));
    const doc=sharedResponseDocument(url,captureSharedResponse(options));
    const box=doc.webBlocks?.find(block=>block.kind==='rich'&&block.text.includes('services:'));
    expect(box).toMatchObject({kind:'rich',width:640,height:180});
    expect(doc.source).toBe(`YAML\n\n${code}\n\n다음 설명`);
    expect(JSON.stringify(box)).toContain('"tag":"pre"');
    expect(JSON.stringify(box)).not.toContain('복사');
  });
  it('SVG 접근성 제목 때문에 전체 응답을 거절하지 않는다',()=>{
    load('<div data-message-author-role="assistant" data-message-id="a"><div>도식<svg viewBox="0 0 24 24"><title>아이콘</title><path d="M 1 1 L 20 20" /></svg></div></div>');
    expect(()=>sharedResponseDocument(url,captureSharedResponse(options))).not.toThrow();
  });
  it('복사 버튼과 실행 스크립트는 학습용 본문과 표시 트리 모두에서 제외한다',()=>{
    load('<div data-message-author-role="assistant" data-message-id="a"><div><button>복사 UI</button><pre>echo study</pre><script>secret()</script></div></div>');
    const doc=sharedResponseDocument(url,captureSharedResponse(options));
    expect(doc.source).not.toContain('복사 UI');expect(doc.source).not.toContain('secret()');
    expect(JSON.stringify(doc.webBlocks)).not.toContain('button');
  });
  it('같은 길이의 본문 변경도 완료 대기 서명에 반영한다',()=>{
    load('<div data-message-author-role="assistant"><p>AAAA</p></div>');const a=captureSharedResponse({...options,capture:false}).signature;
    document.querySelector('p')!.textContent='BBBB';expect(captureSharedResponse({...options,capture:false}).signature).not.toBe(a);
  });
});
