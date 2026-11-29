import test from "node:test";
import assert from "node:assert/strict";
import {createRepoAttention,claimRepoAttention} from "../repo-attention.js";
const empty={loaded:true,empty:true,visible:true,available:true},tick=()=>new Promise(r=>setImmediate(r));
test("durable first exposure, no click needed, survives reload and login",async()=>{
 let stored=false,claims=0;const claim=async()=>{claims++;if(stored)return false;stored=true;return true};
 let on=false;const a=createRepoAttention({claim,paint:v=>{on=v}});
 a.update(empty);assert.equal(on,false);await tick();assert.equal(stored,true);assert.equal(on,true);
 a.update({...empty,visible:false});assert.equal(on,false);a.update(empty);await tick();assert.equal(on,false);
 const b=createRepoAttention({claim,paint:v=>{on=v}});b.update(empty);await tick();assert.equal(on,false);assert.equal(claims,2);
});
test("existing repository consumes onboarding; deleting all cannot rearm",async()=>{
 let claims=0,on=false;const a=createRepoAttention({claim:async()=>{claims++;return true},paint:v=>{on=v}});
 a.update({...empty,empty:false});await tick();a.update(empty);await tick();assert.equal(on,false);assert.equal(claims,1);
});
test("pending claim cannot resurrect dismissed animation",async()=>{
 let resolve,on=false;const a=createRepoAttention({claim:()=>new Promise(r=>resolve=r),paint:v=>{on=v}});
 a.update(empty);await tick();a.dismiss();resolve(true);await tick();assert.equal(on,false);
});
test("persistent storage unavailable fails closed",async()=>{
 let on=false;const a=createRepoAttention({claim:async()=>{throw Error("blocked")},paint:v=>{on=v}});
 a.update(empty);await tick();assert.equal(on,false);
});
test("fallback claim persists and migrates the old key",async()=>{
 const data=new Map();globalThis.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 globalThis.indexedDB={open(){throw Error("unavailable")}};
 assert.equal(await claimRepoAttention(),true);assert.equal(await claimRepoAttention(),false);
 assert.equal(data.get("cluster-note.attention.repoAdd"),"1");
 delete globalThis.localStorage;delete globalThis.indexedDB;
 assert.equal(await claimRepoAttention(),false);
});
