import {test} from "node:test";
import assert from "node:assert/strict";
import {isPptx,slideNumber,pinchDistance} from "../ppt-viewer.js";
test("PPTX detection respects file kind and format",()=>{assert.equal(isPptx({kind:"file",name:"Deck.PPTX"}),true);assert.equal(isPptx({kind:"file",mime:"application/vnd.openxmlformats-officedocument.presentationml.presentation"}),true);assert.equal(isPptx({kind:"file",name:"Deck.ppt"}),false);assert.equal(isPptx({kind:"text",name:"Deck.pptx"}),false)});
test("large deck exact one-based navigation",()=>{for(const v of [1,1000,2000])assert.equal(slideNumber(v,2000),v);for(const v of ["",0,-1,2001,"1e3","3.5","Infinity"])assert.equal(slideNumber(v,2000),null)});
test("pinch distance",()=>{assert.equal(pinchDistance([{clientX:0,clientY:0},{clientX:3,clientY:4}]),5);assert.equal(pinchDistance([]),0)});
