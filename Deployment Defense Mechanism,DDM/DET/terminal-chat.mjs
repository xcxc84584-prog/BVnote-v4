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
 const engine='export class Terminal{constructor(options){this.options=options;this.cols=80;this.rows=24;globalThis.fakeTerm=this;this.output=""}loadAddon(){}open(){}onData(fn){this.data=fn;return {dispose(){}}}write(s,cb){this.output+=s;setTimeout(cb,1)}writeln(s){this.output+=s+"\\r\\n"}reset(){this.output=""}dispose(){}focus(){}}';
 await page.route(C.xterm,r=>r.fulfill({contentType:"text/javascript",headers:{"access-control-allow-origin":"*"},body:engine}));
 await page.route(C.fit,r=>r.fulfill({contentType:"text/javascript",headers:{"access-control-allow-origin":"*"},body:"export class FitAddon{fit(){}}"}));
 await page.route(C.css,r=>r.fulfill({contentType:"text/css",headers:{"access-control-allow-origin":"*"},body:""}));
 await page.goto(base+"/fixture");
 await page.evaluate(async()=>{
 const {openTerminal}=await import("/agent-workspace/terminal.js");
 window.inputs=[];window.calls=[];window.states=[];window.logs=[];window.expected="A😀B\u001b[A\t\r\u0003";
 let alive=true;let output="boot\r\n",offset=0;
 window.term=await openTerminal({rootId:"r",host:document.querySelector("#terminal"),valid:()=>alive,visible:()=>true,record:(...x)=>logs.push(x),onState:s=>states.push(s),words:s=>s,link:{async request(method,a){calls.push(method);if(method==="terminal.create")return {sessionId:"s"};if(method==="terminal.input"){inputs.push(a.data);output+=a.data;await new Promise(r=>setTimeout(r,10));return {ok:true}}if(method==="terminal.output"){const data=output.slice(a.offset);return {data,next:output.length,lost:false,running:true}}if(method==="terminal.close"){alive=false;return {closed:true}}return {ok:true}}}});
 for(const s of ["A","😀","B","\u001b[A","\t","\r","\u0003"])fakeTerm.data(s);
 });
 await page.waitForFunction(()=>inputs.join("")===expected);
 await page.waitForFunction(()=>fakeTerm.output==="boot\r\n"+expected);
 const result=await page.evaluate(async()=>{await term.close();return {input:inputs.join(""),inputRequests:inputs.length,output:fakeTerm.output,states,errors:logs.filter(x=>x[0]==="error")}});
 assert.equal(result.input,"A😀B\u001b[A\t\r\u0003");assert.equal(result.output,"boot\r\n"+result.input);assert.deepEqual(result.errors,[]);
 if(fixed){
 assert.ok(result.inputRequests<7,"burst must use fewer requests");
 await page.evaluate(async()=>{const {createChatFileDialog}=await import("/chat-file-dialog.js");window.dialogTest=createChatFileDialog({t:k=>({ws_panelChatFile:"聊天文件",fileEditorFilename:"文件名稱",fileEditorEdit:"編輯",cancel:"取消"})[k]||k,extension:".md",maxLength:237,onSubmit:n=>window.saved=n});dialogTest.dialog.showModal();dialogTest.field.focus()});
 const ui=await page.evaluate(()=>{const d=dialogTest.dialog,l=d.querySelector("label"),i=dialogTest.field,b=[...d.querySelectorAll("button")],r=e=>e.getBoundingClientRect().toJSON();return {label:l.textContent,input:r(i),buttons:b.map(r),dialog:r(d),scroll:d.scrollHeight,client:d.clientHeight,outline:getComputedStyle(i).outlineOffset}});
 assert.equal(ui.label,"文件名稱（.md）");assert.equal(ui.buttons[0].y,ui.buttons[1].y);assert.ok(ui.buttons[1].bottom<=ui.dialog.bottom+1);assert.ok(ui.scroll<=ui.client+1);assert.ok(parseFloat(ui.outline)<=0);
 await page.locator(".chatFileDialog input").fill("note.md");await page.locator(".chatFileDialog button[type=submit]").click();assert.equal(await page.evaluate(()=>saved),"note.md");
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({event:"ddm.det",chainId:"FIX-terminal-chat",viewport,inputRequests:result.inputRequests,bytes:result.output.length,fixed}));await page.close()
 }
}finally{await browser?.close();await new Promise(r=>server.close(r))}
