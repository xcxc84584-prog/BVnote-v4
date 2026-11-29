import test from "node:test";
import assert from "node:assert/strict";
import {createRepoAttention} from "../repo-attention.js";
const empty={loaded:true,empty:true,visible:true,available:true};
function setup(){let on=false;const a=createRepoAttention({paint:v=>{on=v}});return {a,on:()=>on}}
test("empty home flashes only after list loaded",()=>{const {a,on}=setup();a.update({...empty,loaded:false});assert.equal(on(),false);a.update(empty);assert.equal(on(),true)});
test("click stops current visit including cancel and repeated render",()=>{const {a,on}=setup();a.update(empty);a.dismiss();a.update({...empty,available:false});a.update(empty);assert.equal(on(),false)});
test("leaving and reentering empty home reactivates",()=>{const {a,on}=setup();a.update(empty);a.dismiss();a.update({...empty,visible:false});assert.equal(on(),false);a.update(empty);assert.equal(on(),true)});
test("new instance after reload ignores old durable markers",()=>{const {a}=setup();a.update(empty);a.dismiss();const b=setup();b.a.update(empty);assert.equal(b.on(),true)});
test("nonempty list stops hint and deleting all reactivates",()=>{const {a,on}=setup();a.update(empty);a.dismiss();a.update({...empty,empty:false});assert.equal(on(),false);a.update(empty);assert.equal(on(),true)});
test("busy state hides hint without consuming it",()=>{const {a,on}=setup();a.update({...empty,available:false});assert.equal(on(),false);a.update(empty);assert.equal(on(),true)});
