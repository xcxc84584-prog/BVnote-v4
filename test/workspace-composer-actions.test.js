import test from "node:test";
import assert from "node:assert/strict";
import {initComposerActions} from "../workspace-composer.js";
import {CORE} from "../linkcore.js";

class Node extends EventTarget {
 constructor(){super();this.children=[];this.attrs={};this.classList={add(){}};this.style={setProperty(){}};this.hidden=false;this.open=false;this.focused=false}
 setAttribute(k,v){this.attrs[k]=String(v)}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children}
 contains(n){return n===this||this.children.some(c=>c.contains(n))}
 focus(){this.focused=true}
 showModal(){assert.equal(this.open,false);this.open=true}
 close(){if(this.open){this.open=false;this.dispatchEvent(new Event("close"))}}
 click(detail=1){this.onclick?.({detail})}
}
function fixture(){
 const doc=Object.assign(new EventTarget(),{createElement:()=>new Node(),createElementNS:()=>new Node()}),trigger=new Node(),dialog=new Node(),events=[],measures=[];
 let writable=true,uploads=0,locale="a";
 const result=initComposerActions({trigger,dialog,doc,t:k=>locale+":"+k,config:CORE.workspace.composerActions,record:(...args)=>events.push(args),available:()=>writable,onUpload:()=>{uploads++},measure:(event,apply)=>{measures.push(event);apply()}});
 const menu=result.element.children[1],upload=menu.children[0],agent=menu.children[1];
 return {result,doc,trigger,dialog,menu,upload,agent,events,measures,uploads:()=>uploads,setAvailable:v=>{writable=v},locale:v=>{locale=v;result.labels()}};
}
test("composer trigger toggles menu, upload is synchronous and never opens Agent",()=>{
 const f=fixture();
 assert.equal(f.menu.hidden,true);f.trigger.click();assert.equal(f.menu.hidden,false);assert.equal(f.trigger.attrs["aria-expanded"],"true");
 f.upload.click();assert.equal(f.uploads(),1);assert.equal(f.menu.hidden,true);assert.equal(f.dialog.open,false);
 f.upload.click();assert.equal(f.uploads(),1);
 f.trigger.click();f.trigger.click();assert.equal(f.menu.hidden,true);assert.equal(f.trigger.attrs["aria-expanded"],"false");
 assert.ok(f.measures.includes("workspace_composer_menu_open"));assert.ok(f.measures.includes("workspace_composer_menu_close"));
});
test("Agent menu opens empty dialog without selecting files; Back closes only active overlay",()=>{
 const f=fixture();f.trigger.click(0);assert.equal(f.upload.focused,true);
 f.agent.click();assert.equal(f.dialog.open,true);assert.equal(f.menu.hidden,true);assert.equal(f.uploads(),0);
 assert.equal(f.result.back(),true);assert.equal(f.dialog.open,false);assert.equal(f.result.back(),false);
 f.trigger.click();assert.equal(f.result.back(),true);assert.equal(f.menu.hidden,true);
 assert.ok(f.events.some(e=>e[1]==="workspace_agent_management_close"));
});
test("disabled state, route cleanup and language updates do not select files",()=>{
 const f=fixture();f.setAvailable(false);f.trigger.click();assert.equal(f.menu.hidden,true);
 f.setAvailable(true);f.trigger.click();f.setAvailable(false);f.upload.click();assert.equal(f.uploads(),0);
 f.result.dismiss("route");assert.equal(f.menu.hidden,true);
 f.setAvailable(true);f.trigger.click();f.agent.click();f.result.dismiss("route");assert.equal(f.dialog.open,false);
 f.locale("b");assert.equal(f.trigger.attrs["aria-label"],"b:ws_composerActions");assert.equal(f.upload.children[1].textContent,"b:ws_panelAttachment");assert.equal(f.agent.children[1].textContent,"b:ws_panelAgent");
});

test("attachment comes first, then download, PS log, Agent and Enter mode",()=>{
 const doc=Object.assign(new EventTarget(),{createElement:()=>new Node(),createElementNS:()=>new Node()});
 const trigger=new Node(),dialog=new Node(),calls=[];
 let canDownload=true;
 const result=initComposerActions({trigger,dialog,doc,t:key=>key,record:()=>{},config:CORE.workspace.composerActions,available:()=>true,
  canDownload:()=>canDownload,onDownload:()=>calls.push("download"),onPsLog:()=>calls.push("pslog"),onUpload:()=>calls.push("upload")});
 const menu=result.element.children[1], [upload,download,psLog,agent,mode]=menu.children;
 assert.deepEqual(menu.children.map(button=>button.children[1].textContent),["ws_panelAttachment","ws_panelDownload","ws_panelPsLog","ws_panelAgent","ws_enterSend"]);
 trigger.click(0);assert.equal(upload.focused,true);download.click();
 trigger.click();upload.click();
 trigger.click();psLog.click();assert.equal(menu.hidden,true);assert.deepEqual(calls,["download","upload","pslog"]);
 canDownload=false;trigger.click(0);assert.equal(download.disabled,true);assert.equal(upload.focused,true);mode.click();assert.equal(mode.children[1].textContent,"ws_enterNewline");assert.equal(menu.hidden,false);mode.click();assert.equal(mode.children[1].textContent,"ws_enterSend");
});

test("Agent match badge updates without changing the composer action layout",()=>{const f=fixture(),mark=f.agent.children[0].children[1];assert.equal(mark.textContent,"×");f.result.setAgentMatch(true,"Matched");assert.equal(mark.textContent,"✓");assert.equal(f.agent.attrs["aria-label"],"a:ws_panelAgent · Matched");f.locale("b");assert.equal(f.agent.attrs["aria-label"],"b:ws_panelAgent · Matched");f.result.setAgentMatch(false,"Mismatch");assert.equal(mark.textContent,"×");assert.equal(f.agent.children[1].textContent,"b:ws_panelAgent");});
