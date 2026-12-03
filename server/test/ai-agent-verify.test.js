import test from "node:test";
import assert from "node:assert/strict";
import {verifyAiKey} from "../ai-agent-verify.js";
import {respondAi} from "../ai-agent-response.js";
import {CORE} from "../../linkcore.js";
const C=CORE.agentAPI.ai,key="sk-example-only";
const req=(b,path=C.verifyPath)=>new Request("https://example.test"+path,{method:"POST",body:JSON.stringify(b)});
const input={profile:C.profile,key};
test("default key verification uses free metadata GET, returns no credential",async()=>{
 const r=await verifyAiKey(req(input),async(url,opts)=>{assert.equal(url,C.modelsUrl+C.model);assert.equal(opts.method,"GET");assert.equal(opts.headers.Authorization,"Bearer "+key);assert.equal(opts.redirect,"error");return Response.json({id:C.model,object:"model"})});
 assert.equal(r.status,200);assert.equal(r.headers.get("Cache-Control"),"no-store");assert.deepEqual(await r.json(),{ok:true,model:C.model,mode:"model"});
});
test("invalid or masked key and invalid mode never call provider",async()=>{
 let count=0;const no=()=>{count++;throw Error("unexpected")};
 for(const b of [{profile:"bad",key},{profile:C.profile,key:"invalid"},{profile:C.profile,key:"sk-...1234"},{profile:C.profile,key:"key_1234"},{...input,mode:"auto"}])assert.equal((await verifyAiKey(req(b),no)).status,400);assert.equal(count,0);
});
test("provider failures have bounded allowlisted diagnostics, never raw secrets",async()=>{
 for(const [status,code,error] of [[401,"invalid_api_key","key_rejected"],[403,"insufficient_permissions","model_permission"],[404,"model_not_found","model_unavailable"],[429,"insufficient_quota","billing_quota"],[429,"rate_limit_exceeded","rate_limit"],[429,"billing_hard_limit_reached","billing_quota"],[403,"organization_verification_required","organization_verification"],[503,"server_is_overloaded","provider_unavailable"]]){
 const r=await verifyAiKey(req(input),()=>Response.json({error:{code,message:key,param:key}},{status})),s=await r.text(),d=JSON.parse(s);assert.equal(d.error,error);assert.equal(d.upstreamStatus,status);assert.equal(d.providerCode,code);assert.equal(d.source,"openai");assert.equal(d.stage,"model");assert.ok(!s.includes(key));assert.equal(r.status,status===429?429:status>=500?502:422)
 }
 const r=await verifyAiKey(req(input),()=>Response.json({error:{code:key,type:key,message:key}},{status:401}));const s=await r.text();assert.ok(!s.includes(key));assert.equal(JSON.parse(s).error,"key_rejected");
});
test("a generic HTTP 200 or wrong model is not accepted",async()=>{
 for(const body of [new Response("<html>OK</html>"),Response.json({id:"other-model"}),Response.json({ok:true})]){const r=await verifyAiKey(req(input),()=>body);assert.equal(r.status,502);assert.equal((await r.json()).error,"invalid_response")}
});
test("paid probe is explicit, sends fixed minimal prompt, no user data",async()=>{
 const r=await verifyAiKey(req({...input,mode:"response",input:"PRIVATE"}),async(url,opts)=>{assert.equal(url,C.responsesUrl);assert.equal(opts.method,"POST");const b=JSON.parse(opts.body);assert.equal(b.model,C.model);assert.equal(b.store,false);assert.equal(b.max_output_tokens,C.probeOutputTokens);assert.equal(b.reasoning.effort,"none");assert.ok(!opts.body.includes("PRIVATE"));return Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text:"OK"}]}]})});
 assert.deepEqual(await r.json(),{ok:true,model:C.model,mode:"response"});
 const bad=await verifyAiKey(req({...input,mode:"response"}),()=>Response.json({status:"incomplete",output:[]}));assert.equal(bad.status,502);
 const restricted=await verifyAiKey(req({...input,mode:"response"}),()=>Response.json({error:{code:"insufficient_permissions"}},{status:403}));assert.equal((await restricted.json()).error,"permission_denied");
});
test("request failure is sanitized and timeouts classified",async()=>{
 const r=await verifyAiKey(req(input),()=>{throw Object.assign(new Error(key),{name:"TimeoutError"})});const s=await r.text();assert.equal(r.status,502);assert.equal(JSON.parse(s).error,"provider_timeout");assert.ok(!s.includes(key));
});
test("chat endpoint uses same billing and permission classifications",async()=>{
 for(const [status,code,error] of [[403,"insufficient_permissions","permission_denied"],[429,"insufficient_quota","billing_quota"],[401,"invalid_api_key","key_rejected"]]){
 const r=await respondAi(req({...input,input:[{role:"user",content:"hello"}]},C.responsePath),()=>Response.json({error:{code,message:key}},{status}));const d=await r.json();assert.equal(d.error,error);assert.equal(d.stage,"response");assert.equal(d.upstreamStatus,status);assert.ok(!JSON.stringify(d).includes(key))
 }
});
