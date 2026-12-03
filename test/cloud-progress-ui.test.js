import test from "node:test";import assert from "node:assert/strict";import {CORE} from "../linkcore.js";import {readFileSync} from "node:fs";import {encodeStorageJournalEvent} from "../agent-journal-event.js";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("progress dialog uses actual stages, six locales and palette",()=>{const h=read("index.html"),s=read("cloud-progress-ui.js"),m=read("language.js").match(/const cloudProgressKeys=(\[[^\n]+?\]),cloudProgressWords=(\{[^\n]+\});/),keys=JSON.parse(m[1]),words=JSON.parse(m[2]);for(const l of CORE.languages){assert.equal(keys.length,words[l].length);assert.ok(words[l].every(Boolean))}for(const key of Object.values(CORE.storageProvider.syncUI.execution.stages))assert.ok(keys.includes(key));assert.match(h,/<progress id="cloudProgressBar"/);assert.match(s,/bar.value=m.completed/);assert.match(s,/beginInteraction/);assert.match(s,/observeFrame/);assert.match(read("style.css"),/\.cloudProgressDialog progress\{[^}]*accent-color:var\(--text\)/);for(const event of Object.values(CORE.storageProvider.syncUI.execution.events)){const id=crypto.randomUUID();assert.equal(encodeStorageJournalEvent({event,chainId:id}),event+":"+id)}});

test("mirror phases have localized labels and real secondary progress bar",()=>{const h=read("index.html"),s=read("cloud-progress-ui.js"),m=read("language.js").match(/const cloudProgressKeys=(\[[^\n]+?\]),cloudProgressWords=(\{[^\n]+\});/),keys=JSON.parse(m[1]);for(const key of Object.values(CORE.storageProvider.mirror.phases))assert.ok(keys.includes(key));assert.match(h,/id="cloudProgressDetailBar"/);assert.match(s,/detailBar.value=d.done/)});

import {initCloudProgress} from "../cloud-progress-ui.js";
class Element extends EventTarget{
 constructor(){super();this.dataset={};this.hidden=false;this.disabled=false;this.open=false;this.textContent="";this.value=0;this.span={dataset:{},textContent:""}}
 querySelector(){return this.span}
 showModal(){this.open=true}
 close(){this.open=false;this.dispatchEvent(new Event("close"))}
 removeAttribute(k){delete this[k]}
 click(){if(!this.disabled)this.dispatchEvent(new Event("click"))}
}
function uiFixture(){
 const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id)},doc=Object.assign(new EventTarget(),{getElementById:get,documentElement:{lang:"en"},visibilityState:"visible"}),logs=[],visible=[];let session,canStart=true;
 const previous={document:globalThis.document,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame};
 globalThis.document=doc;globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
 const ui=initCloudProgress({getSession:()=>session,record:(...args)=>logs.push(args),t:k=>k,doc,enabled:()=>true,supported:()=>true,canStart:()=>canStart,getSource:()=>"source chat",onVisibility:v=>visible.push(v)});
 return {ui,get,logs,visible,setSession:v=>session=v,setCanStart:v=>canStart=v,restore(){for(const [k,v] of Object.entries(previous)){if(v===undefined)delete globalThis[k];else globalThis[k]=v}}}
}
test("background Push reopens the same running job and retains the final progress; Pull stays modal",async()=>{
 const f=uiFixture();let calls=0,options,finish,pullFinish,pullCalls=0;const session={mirror:true,status:{running:false},push:o=>{calls++;options=o;return new Promise(r=>finish=r)},pull:()=>{pullCalls++;return new Promise(r=>pullFinish=r)}};
 f.setSession(session);try{
 const job=f.ui.run("push");assert.equal(calls,1);assert.equal(f.get("cloudProgressDialog").open,true);options.onProgress({stage:"push",completed:2,total:4,ackCount:3,detail:{key:"stage",done:3,total:7}});
 f.get("cloudProgressBackground").click();assert.equal(f.get("cloudProgressDialog").open,false);assert.equal(options.shouldStop(),false);assert.equal(f.get("wsCloudCommit").disabled,false);assert.equal(f.get("wsCloudPull").disabled,true);
 f.setCanStart(false);f.ui.availability();assert.equal(f.visible.at(-1),true);assert.deepEqual(await f.ui.run("push"),{reopened:true});assert.equal(calls,1);assert.equal(f.get("cloudProgressAck").textContent,"3");assert.equal(f.get("cloudProgressCount").textContent,"2 / 4");assert.equal(f.get("cloudProgressSource").textContent,"cloudPushSource · source chat");
 f.get("cloudProgressDialog").dispatchEvent(new Event("cancel",{cancelable:true}));assert.equal(f.get("cloudProgressDialog").open,false);
 options.onProgress({stage:"finish",completed:4,total:4,ackCount:7});finish({ackCount:7,remaining:0});await job;assert.equal(f.get("cloudProgressDialog").open,false);await f.ui.run("push");assert.equal(calls,1);assert.equal(f.get("cloudProgressStatus").textContent,"cloudProgressComplete");assert.equal(f.get("cloudProgressAck").textContent,"7");assert.equal(f.get("cloudProgressRestart").disabled,true);f.get("cloudProgressClose").click();
 f.setCanStart(true);const pull=f.ui.run("pull");assert.equal(pullCalls,1);assert.equal(f.get("cloudProgressBackground").hidden,true);f.get("cloudProgressDialog").dispatchEvent(new Event("cancel",{cancelable:true}));assert.equal(f.get("cloudProgressDialog").open,true);pullFinish({merged:2});await pull;f.get("cloudProgressClose").click();await f.ui.run("push");assert.equal(f.get("cloudProgressAck").textContent,"7");assert.equal(calls,1);f.get("cloudProgressRestart").click();assert.equal(calls,2);f.get("cloudProgressCancel").click();assert.equal(options.shouldStop(),true);finish({cancelled:true});await Promise.resolve();await Promise.resolve();assert.ok(f.logs.some(x=>x[1]===CORE.storageProvider.syncUI.execution.events.backgroundHide));assert.ok(f.logs.some(x=>x[1]===CORE.storageProvider.syncUI.execution.events.backgroundShow));
 }finally{f.ui.invalidate();f.restore()}
});
test("session invalidation clears upload history and stops hidden job",async()=>{const f=uiFixture();let finish,options;const s={status:{running:false},push:o=>{options=o;return new Promise(r=>finish=r)}};f.setSession(s);try{const job=f.ui.run("push");f.get("cloudProgressBackground").click();f.setSession(null);f.ui.invalidate();assert.equal(options.shouldStop(),true);finish({ackCount:1});await job;assert.equal(f.get("wsCloudCommit").disabled,true);assert.equal(f.visible.at(-1),false)}finally{f.restore()}});
