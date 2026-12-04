import test from "node:test";
import assert from "node:assert/strict";
import {resizeComposer,readEnterMode,saveEnterMode,shouldSendOnEnter,bindComposerEnter} from "../workspace-composer.js";
test("composer grows and shrinks with measured text and scrolls at cap",()=>{
 const old=globalThis.getComputedStyle;
 globalThis.getComputedStyle=()=>({borderTopWidth:"1px",borderBottomWidth:"1px"});
 try{
 let needed=42;
 const input={clientWidth:200,style:{},get scrollHeight(){return needed},get clientHeight(){return Math.min(178,Math.max(42,parseFloat(this.style.height)-2))}};
 resizeComposer(input);assert.equal(input.style.height,"44px");assert.equal(input.style.overflowY,"hidden");
 needed=100;resizeComposer(input);assert.equal(input.style.height,"102px");
 needed=400;resizeComposer(input);assert.equal(input.style.overflowY,"auto");
 needed=42;resizeComposer(input);assert.equal(input.style.height,"44px");assert.equal(input.style.overflowY,"hidden");
 }finally{globalThis.getComputedStyle=old}
});

test("Enter defaults to send and respects user-specific saved preferences",()=>{const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};assert.equal(readEnterMode("a",storage).mode,"send");assert.equal(saveEnterMode("a","newline",storage),true);assert.equal(readEnterMode("a",storage).mode,"newline");assert.equal(readEnterMode("b",storage).mode,"send");assert.equal(readEnterMode("a",{getItem(){throw Error()}}).ok,false)});
test("Enter sends only outside IME and modifiers",()=>{const e={key:"Enter"};assert.equal(shouldSendOnEnter("send",e),true);for(const x of [{shiftKey:true},{isComposing:true},{keyCode:229},{ctrlKey:true}])assert.equal(shouldSendOnEnter("send",{...e,...x}),false);assert.equal(shouldSendOnEnter("newline",e),false);assert.equal(shouldSendOnEnter("send",e,true),false)});
test("keyboard and mobile input share submit without repeated Enter or IME",()=>{const input=new EventTarget();let mode="send",n=0;bindComposerEnter(input,{getMode:()=>mode,submit:()=>n++});const fire=(type,props={})=>{const e=Object.assign(new Event(type,{cancelable:true}),props);input.dispatchEvent(e);return e};assert.equal(fire("keydown",{key:"Enter"}).defaultPrevented,true);fire("keydown",{key:"Enter",repeat:true});fire("beforeinput",{inputType:"insertLineBreak"});assert.equal(n,1);fire("keyup",{key:"Enter"});fire("compositionstart");fire("keydown",{key:"Enter"});fire("beforeinput",{inputType:"insertLineBreak"});fire("compositionend");assert.equal(n,1);fire("keydown",{key:"Enter",shiftKey:true});assert.equal(fire("beforeinput",{inputType:"insertLineBreak"}).defaultPrevented,false);fire("keyup",{key:"Enter"});assert.equal(fire("beforeinput",{inputType:"insertLineBreak"}).defaultPrevented,true);assert.equal(n,2);mode="newline";assert.equal(fire("keydown",{key:"Enter"}).defaultPrevented,false);assert.equal(n,2)});
