import test from "node:test";
import assert from "node:assert/strict";
import {relocateDirectory} from "../repository-relocate.js";

const missing=()=>Object.assign(new Error("missing"),{name:"NotFoundError"});
function fixture({duplicate=false,missingDestination=false}={}){
 const item={isSameEntry:async other=>other===item};
 let inSource=true,inTarget=false;
 const from={
  getDirectoryHandle:async id=>{assert.equal(id,"repo_test");if(!inSource)throw missing();return item},
  moveRepository:async(id,to)=>{assert.equal(id,"repo_test");inTarget=!missingDestination;if(!duplicate)inSource=false}
 };
 const to={getDirectoryHandle:async id=>{assert.equal(id,"repo_test");if(!inTarget)throw missing();return item}};
 return {from,to,state:()=>({inSource,inTarget})};
}
test("cloud relocation succeeds only when source disappears and identity is preserved",async()=>{
 const f=fixture();const phases=[];
 const undo=await relocateDirectory(f.from,f.to,"repo_test",()=>{},{checkpoint:async phase=>phases.push(phase)});
 assert.equal(typeof undo,"function");assert.deepEqual(f.state(),{inSource:false,inTarget:true});
 assert.deepEqual(phases,["cloud","moved"]);
});
test("cloud relocation rejects duplicate source and destination without success checkpoint",async()=>{
 const f=fixture({duplicate:true});const phases=[];
 await assert.rejects(relocateDirectory(f.from,f.to,"repo_test",()=>{},{checkpoint:async phase=>phases.push(phase)}),/moveRollbackFailed/);
 assert.deepEqual(f.state(),{inSource:true,inTarget:true});
 assert.deepEqual(phases,["cloud"]);
});
test("cloud relocation rejects missing destination without success checkpoint",async()=>{
 const f=fixture({missingDestination:true});const phases=[];
 await assert.rejects(relocateDirectory(f.from,f.to,"repo_test",()=>{},{checkpoint:async phase=>phases.push(phase)}),/moveRollbackFailed/);
 assert.deepEqual(phases,["cloud"]);
});
