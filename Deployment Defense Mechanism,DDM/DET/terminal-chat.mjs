import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFileSync,existsSync} from "node:fs";
import {resolve,sep,extname} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
import {CORE} from "../../linkcore.js";
const root=fileURLToPath(new URL("../../",import.meta.url));
const fixed=existsSync(resolve(root,"chat-file-dialog.js"));
const server=createServer((req,res)=>{try{const p=new URL(req.url,"http://localhost").pathname;if(p==="/fixture"){res.setHeader("Content-Type","text/html");res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/chat-file-dialog.css"></head><body><div id="terminal" style="width:300px;height:200px"></div></body></html>');return}const f=resolve(root,"."+decodeURIComponent(p));if(!f.startsWith(root.endsWith(sep)?root:root+sep))throw Error();res.setHeader("Content-Type",extname(f)===".css"?"text/css":"text/javascript");res.end(readFileSync(f))}catch{res.statusCode=404;res.end()}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const base="http://127.0.0.1:"+server.address().port,C=CORE.agentAPI.workspaceUI.terminal;
let browser;
try{
 browser=await chromium.launch({headless:true});
 for(const viewport of [{width:320,height:320},{width:390,height:844},{width:1280,height:800}]){
 const page=await browser.newPage({viewport});const errors=[];page.on("pageerror",e=>errors.push(e.message));
 const engine='export class Terminal{constructor(options){this.options=options;this.cols=80;this.rows=24;globalThis.fakeTerm=this;this.output="";this.writes=[]}loadAddon(){}open(){}onData(fn){this.data=fn;return {dispose(){}}}write(s,cb){this.writes.push(s);this.output+=s;setTimeout(cb,1)}writeln(s){this.output+=s+"\\r\\n"}reset(){this.output=""}dispose(){}focus(){}}';
 await page.route(C.xterm,r=>r.fulfill({contentType:"text/javascript",headers:{"access-control-allow-origin":"*"},body:engine}));
 await page.route(C.fit,r=>r.fulfill({contentType:"text/javascript",headers:{"access-control-allow-origin":"*"},body:"export class FitAddon{fit(){}}"}));
 await page.route(C.css,r=>r.fulfill({contentType:"text/css",headers:{"access-control-allow-origin":"*"},body:""}));
 await page.goto(base+"/fixture");
 await page.evaluate(async()=>{
 const {openTerminal}=await import("/agent-workspace/terminal.js");
 window.inputs=[];window.calls=[];window.states=[];window.logs=[];window.resizes=[];window.expected="A😀B\u001b[A\t\r\u0003";
 let alive=true;let output="boot\r\n";window.appendOutput=s=>output+=s;const {CORE}=await import("/linkcore.js");const C=CORE.agentAPI.workspaceUI.terminal;
 window.term=await openTerminal({rootId:"r",host:document.querySelector("#terminal"),valid:()=>alive,visible:()=>true,record:(...x)=>logs.push(x),onState:s=>states.push(s),words:s=>s,link:{async request(method,a){calls.push(method);if(method==="terminal.create")return {sessionId:"s"};if(method==="terminal.input"){inputs.push(a.data);output+=a.data;await new Promise(r=>setTimeout(r,10));return {ok:true}}if(method==="terminal.output"){let end=Math.min(output.length,a.offset+C.batchChars);if(end<output.length&&output.charCodeAt(end)>=0xdc00&&output.charCodeAt(end)<=0xdfff)end++;const data=output.slice(a.offset,end);return {data,next:end,lost:false,running:true}}if(method==="terminal.resize"){resizes.push([a.cols,a.rows]);return {ok:true}}if(method==="terminal.close"){alive=false;return {closed:true}}return {ok:true}}}});
 for(const s of ["A","😀","B","\u001b[A","\t","\r","\u0003"])fakeTerm.data(s);
 });
 await page.waitForFunction(()=>inputs.join("")===expected);
 await page.waitForFunction(()=>fakeTerm.output==="boot\r\n"+expected);
 const result=await page.evaluate(()=>({input:inputs.join(""),inputRequests:inputs.length,output:fakeTerm.output,states,errors:logs.filter(x=>x[0]==="error")}));
 if(fixed){
 const extra=await page.evaluate(async()=>{const {CORE}=await import("/linkcore.js");const C=CORE.agentAPI.workspaceUI.terminal;const text="x".repeat(C.inputChars-1)+"😀"+("資料😀".repeat(5000));window.largeInput=text;fakeTerm.data(text);return text.length});
 await page.waitForFunction(()=>inputs.join("")===expected+largeInput);
 const largeOutput=await page.evaluate(async()=>{const {CORE}=await import("/linkcore.js");const C=CORE.agentAPI.workspaceUI.terminal;const text="x".repeat(C.renderChars-1)+"😀"+("大量輸出😀\r\n".repeat(10000));window.largeOutput=text;appendOutput(text);fakeTerm.cols=90;term.resize();fakeTerm.cols=100;term.resize();fakeTerm.cols=110;term.resize();return text.length});
 await page.waitForFunction(()=>fakeTerm.output==="boot\r\n"+expected+largeInput+largeOutput);
 await page.waitForFunction(()=>resizes.some(x=>x[0]===110));
 const bulk=await page.evaluate(()=>({inputChunks:inputs.slice(1).map(x=>[x.length,x.charCodeAt(0),x.charCodeAt(x.length-1)]),renderChunks:fakeTerm.writes.map(x=>[x.length,x.charCodeAt(0),x.charCodeAt(x.length-1)]),resizes,errors:logs.filter(x=>x[0]==="error")}));
 for(const [len,first,last] of bulk.inputChunks){assert.ok(len<=C.inputChars);assert.ok(!(first>=0xdc00&&first<=0xdfff));assert.ok(!(last>=0xd800&&last<=0xdbff))}
 for(const [len,first,last] of bulk.renderChunks){assert.ok(len<=C.renderChars);assert.ok(!(first>=0xdc00&&first<=0xdfff));assert.ok(!(last>=0xd800&&last<=0xdbff))}
 assert.deepEqual(bulk.resizes,[[110,24]]);assert.deepEqual(bulk.errors,[]);console.log(JSON.stringify({event:"ddm.bulk",viewport,extraInputChars:extra,largeOutputChars:largeOutput,inputChunks:bulk.inputChunks.length,renderChunks:bulk.renderChunks.length}));
 }
 await page.evaluate(()=>term.close());
 assert.equal(result.input,"A😀B\u001b[A\t\r\u0003");assert.equal(result.output,"boot\r\n"+result.input);assert.deepEqual(result.errors,[]);
 if(fixed){
 assert.ok(result.inputRequests<7,"burst must use fewer requests");
 for(const locale of CORE.languages){
 await page.evaluate(async locale=>{const {CORE}=await import("/linkcore.js"),{createChatFileDialog}=await import("/chat-file-dialog.js");localStorage.setItem(CORE.keys.locale,locale);document.documentElement.lang=locale;const {t}=await import("/language.js?test="+locale);window.expectedLabel=t("fileEditorFilename")+"（.md）";window.saved=null;window.dialogTest=createChatFileDialog({t:k=>k==="cancel"?t("ws_cancel"):t(k),extension:".md",maxLength:237,onSubmit:n=>window.saved=n});dialogTest.dialog.showModal();dialogTest.field.focus()},locale);
 const ui=await page.evaluate(()=>{const d=dialogTest.dialog,l=d.querySelector("label"),i=dialogTest.field,b=[...d.querySelectorAll("button")],r=e=>e.getBoundingClientRect().toJSON();return {label:l.textContent,expectedLabel,input:r(i),buttons:b.map(r),dialog:r(d),scroll:d.scrollHeight,client:d.clientHeight,outline:getComputedStyle(i).outlineOffset,disabled:b[1].disabled}});
 assert.equal(ui.label,ui.expectedLabel);if(locale==="zh-TW")assert.equal(ui.label,"文件名稱（.md）");assert.equal(ui.buttons[0].y,ui.buttons[1].y);assert.ok(ui.buttons[1].bottom<=ui.dialog.bottom+1);assert.ok(ui.scroll<=ui.client+1);assert.ok(parseFloat(ui.outline)<=0);assert.equal(ui.disabled,true);
 await page.locator(".chatFileDialog input").fill("../x");assert.equal(await page.locator(".chatFileDialog button[type=submit]").isDisabled(),true);
 await page.locator(".chatFileDialog input").fill("note.md");await page.locator(".chatFileDialog button[type=submit]").click();assert.equal(await page.evaluate(()=>saved),"note.md");
 await page.evaluate(()=>{dialogTest.dialog.close();dialogTest.dialog.remove()});
 }
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({event:"ddm.det",chainId:"FIX-terminal-chat",viewport,inputRequests:result.inputRequests,bytes:result.output.length,fixed}));await page.close()
 }
}finally{await browser?.close();await new Promise(r=>server.close(r))}
