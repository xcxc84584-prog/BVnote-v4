import test from "node:test";import assert from "node:assert/strict";
import {aiDiagnostic,diagnosticText,withAgentLogin,isVerifiedAiResponse,aiFailureLabel} from "../agent-diagnostics.js";
import {CORE} from "../linkcore.js";
const C=CORE.agentAPI.ai;
test("browser distinguishes Worker authorization and provider authentication without raw errors",()=>{
 const worker=aiDiagnostic(401,{error:"unauthorized"});assert.equal(worker.label,"aiSignIn");assert.equal(worker.source,"worker");
 const provider=aiDiagnostic(422,{error:"key_rejected",source:"openai",stage:"model",upstreamStatus:401,providerCode:"invalid_api_key",message:"sk-secret"});
 assert.equal(provider.label,"aiDiagKeyRejected");assert.match(diagnosticText(provider),/OpenAI HTTP 401/);assert.doesNotMatch(diagnosticText(provider),/sk-secret/);
 const forged=aiDiagnostic(502,{source:"openai",error:"sk-secret",stage:"sk-secret",providerCode:"sk-secret",upstreamStatus:"sk-secret"});assert.doesNotMatch(diagnosticText(forged),/sk-secret/);
 assert.equal(aiDiagnostic(404,{}).label,"aiDiagDeploy");assert.equal(aiDiagnostic(200,{}).label,"aiDiagResponse");assert.equal(aiFailureLabel("billing_quota"),"aiDiagBilling");
});
test("only explicit unauthorized Worker response recovers login once",async()=>{
 let calls=[],invalidated=[],recovered=0;
 const config={sub:"u",loginCredential:async()=>({token:"old"}),recoverLogin:async()=>{recovered++;return {token:"new"}},invalidateLogin:v=>invalidated.push(v),active:()=>true,request:async token=>{calls.push(token);return token==="old"?{status:401,body:{error:"unauthorized"}}:{status:200,body:{ok:true}}}};
 const r=await withAgentLogin(config);assert.equal(r.status,200);assert.deepEqual(calls,["old","new"]);assert.deepEqual(invalidated,["old"]);assert.equal(recovered,1);
 for(const result of [{status:422,body:{error:"key_rejected"}},{status:429,body:{error:"billing_quota"}},{status:401,body:{error:"unknown"}}]){let n=0;assert.deepEqual(await withAgentLogin({...config,request:async()=>{n++;return result}}),result);assert.equal(n,1)}
});
test("abandoned dialog never sends key or retries",async()=>{
 let active=true,called=0;const result=await withAgentLogin({sub:"u",loginCredential:async()=>{active=false;return {token:"old"}},recoverLogin:async()=>null,invalidateLogin:()=>{},active:()=>active,request:async()=>{called++}});assert.equal(result,null);assert.equal(called,0)
});
test("verification requires correct response shape and probe mode",()=>{
 assert.equal(isVerifiedAiResponse({status:200,body:{ok:true,model:C.model,mode:"model"}},"model"),true);
 assert.equal(isVerifiedAiResponse({status:200,body:{ok:true,model:C.model}},"model"),true);
 assert.equal(isVerifiedAiResponse({status:200,body:{ok:true,model:C.model}},"response"),false);
 assert.equal(isVerifiedAiResponse({status:200,body:{ok:true,model:C.model,mode:"response"}},"response"),true);
 assert.equal(isVerifiedAiResponse({status:200,body:{ok:true,model:"other"}},"model"),false);
});
