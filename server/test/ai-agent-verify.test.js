import test from "node:test";
import assert from "node:assert/strict";
import {verifyAiKey} from "../ai-agent-verify.js";
import {CORE} from "../../linkcore.js";
const C=CORE.agentAPI.ai,key="sk-example-only";
const req=b=>new Request("https://example.test"+C.verifyPath,{method:"POST",body:JSON.stringify(b)});
test("key verification uses fixed OpenAI model endpoint, returns no credential",async()=>{
 const r=await verifyAiKey(req({profile:C.profile,key}),async(url,opts)=>{assert.equal(url,C.modelsUrl+C.model);assert.equal(opts.headers.Authorization,"Bearer "+key);assert.equal(opts.redirect,"error");return new Response(null,{status:200})});
 assert.equal(r.status,200);assert.equal(r.headers.get("Cache-Control"),"no-store");assert.deepEqual(await r.json(),{ok:true,model:C.model});
});
test("invalid profile, invalid key and provider errors never leak secret",async()=>{
 const no=()=>{throw Error("unexpected")};
 assert.equal((await verifyAiKey(req({profile:"bad",key}),no)).status,400);
 assert.equal((await verifyAiKey(req({profile:C.profile,key:"invalid"}),no)).status,400);
 const r=await verifyAiKey(req({profile:C.profile,key}),()=>new Response(key,{status:401}));assert.equal(r.status,422);assert.ok(!(await r.text()).includes(key));
});
