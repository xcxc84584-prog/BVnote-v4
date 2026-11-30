import test from "node:test";
import assert from "node:assert/strict";
import {resizeComposer} from "../workspace-composer.js";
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
