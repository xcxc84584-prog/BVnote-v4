import {test} from "node:test";
import assert from "node:assert/strict";
import {isPptx,slideNumber,pinchDistance,pinchCenter,movingPinchOffset,pptModes,pptErrorCode,openPptWithFallback} from "../ppt-viewer.js";
test("PPTX detection respects file kind and format",()=>{assert.equal(isPptx({kind:"file",name:"Deck.PPTX"}),true);assert.equal(isPptx({kind:"file",mime:"application/vnd.openxmlformats-officedocument.presentationml.presentation"}),true);assert.equal(isPptx({kind:"file",name:"Deck.ppt"}),false);assert.equal(isPptx({kind:"text",name:"Deck.pptx"}),false)});
test("large deck exact one-based navigation",()=>{for(const v of [1,1000,2000])assert.equal(slideNumber(v,2000),v);for(const v of ["",0,-1,2001,"1e3","3.5","Infinity"])assert.equal(slideNumber(v,2000),null)});
test("pinch distance",()=>{assert.equal(pinchDistance([{clientX:0,clientY:0},{clientX:3,clientY:4}]),5);assert.equal(pinchDistance([]),0)});

test("cross-origin worker scripts are not launched directly",()=>{assert.deepEqual(pptModes("https://cdn.example/dist/pptx.mjs","https://note.example",true),["main"]);assert.deepEqual(pptModes("/vendor/pptx.mjs","https://note.example",true),["worker","main"]);assert.deepEqual(pptModes("/vendor/pptx.mjs","https://note.example",false),["main"])});
test("worker failure releases candidate and retries with fresh buffer",async()=>{const events=[];const bytes=new Uint8Array([1,2,3]).buffer;const viewer=await openPptWithFallback({modes:["worker","main"],bytes,active:()=>true,onFailure:(m,e,retry)=>events.push([m,pptErrorCode(e),retry]),create(mode){return {slideCount:mode==="main"?10:0,async load(buffer){assert.notEqual(buffer,bytes);assert.deepEqual([...new Uint8Array(buffer)],[1,2,3]);if(mode==="worker")throw Object.assign(new Error(),{name:"SecurityError"})},destroy(){events.push("destroy "+mode)}}}});assert.equal(viewer.slideCount,10);assert.deepEqual(events,["destroy worker",["worker","SecurityError",true]])});

// Contract: @silurus/ooxml v0.90.0, packages/core/src/worker/resource-policy.ts and resource-policy.generated.ts.
import {CORE} from "../linkcore.js";
test("PPTX options respect upstream hard archive-entry ceiling",()=>{const limits=CORE.ppt.resourceLimits;assert.ok(Number.isSafeInteger(limits.maxArchiveEntries));assert.ok(limits.maxArchiveEntries>0&&limits.maxArchiveEntries<=20000);assert.ok(limits.maxArchiveEntryBytes>0);assert.ok(limits.maxTotalInflatedBytes>=limits.maxArchiveEntryBytes);assert.ok(Object.isFrozen(limits))});

const anchorFixture={left:100,top:500,from:{x:150,y:120},to:{x:150,y:120},width:600,height:300,ratio:1,viewportWidth:400,gap:12,gutter:8,count:1000};
test("pinch midpoint follows two fingers",()=>{assert.deepEqual(pinchCenter([{clientX:10,clientY:20},{clientX:30,clientY:60}]),{x:20,y:40});assert.equal(pinchCenter([]),null)});
test("two finger translation pans without changing scale",()=>{assert.deepEqual(movingPinchOffset({...anchorFixture,to:{x:180,y:80}}),{left:70,top:540})});
test("scale and translation preserve slide-relative anchor including fixed gaps",()=>{const p=movingPinchOffset({...anchorFixture,ratio:2,to:{x:180,y:140}});assert.deepEqual(p,{left:312,top:1076})});
test("centered slide geometry stays centered until wider than viewport",()=>{const p=movingPinchOffset({...anchorFixture,left:0,top:12,width:200,height:100,viewportWidth:400,from:{x:200,y:50},to:{x:200,y:50},ratio:2});assert.deepEqual(p,{left:8,top:62})});
