import test from "node:test";
import assert from "node:assert/strict";
import {CORE} from "../../linkcore.js";
import {workerFetch,requestDeadline,transportCause} from "../ai-agent-transport.js";
import {verifyAiKey} from "../ai-agent-verify.js";
import {respondAi} from "../ai-agent-response.js";
const C=CORE.agentAPI.ai;
const key="sk-fake-transport-test";
const make=(payload,signal)=>({body:new Response(JSON.stringify(payload)).body,signal});
const payload={profile:C.profile,key};
test("default fetch calls native global receiver, not detached function",async()=>{
 const original=globalThis.fetch;let calls=0;
 try{
 globalThis.fetch=function(url,opts){assert.equal(this,globalThis);calls++;assert.equal(opts.headers.Authorization,"Bearer "+key);return Promise.resolve(Response.json(url===C.modelsUrl+C.model?{id:C.model}:{status:"completed",output:[{type:"message",content:[{type:"output_text",text:"OK"}]}]}))};
 assert.equal((await verifyAiKey(make(payload))).status,200);
 assert.equal((await verifyAiKey(make({...payload,mode:"response"}))).status,200);
 assert.equal((await respondAi(make({...payload,input:[{role:"user",content:"test"}]}))).status,200);
 assert.equal(calls,3);
 }finally{globalThis.fetch=original}
});
test("deadline supports missing or inaccessible incoming signal",()=>{
 for(const request of [{},{get signal(){throw new TypeError("unsupported")}}]){
 const d=requestDeadline(request,1000);assert.equal(d.signal.aborted,false);d.close();d.close()
 }
});
test("client disconnect is forwarded and timer disposed",()=>{
 const a=new AbortController();const d=requestDeadline({signal:a.signal},1000);
 a.abort();assert.equal(d.signal.aborted,true);assert.equal(transportCause(new Error(),d),"aborted");d.close()
});
test("timeout is distinguishable from client abort",async()=>{
 const d=requestDeadline({},5);try{await new Promise(resolve=>d.signal.addEventListener("abort",resolve,{once:true}));assert.equal(d.timedOut,true);assert.equal(transportCause(new Error(),d),"deadline")}finally{d.close()}
});
test("transport failure gives only an allowlisted cause, no exception or credential",async()=>{
 const r=await verifyAiKey(make({...payload,mode:"response"}),()=>{throw new TypeError("Illegal invocation "+key)});
 const s=await r.text();assert.equal(r.status,502);assert.equal(JSON.parse(s).cause,"fetch_binding");assert.ok(!s.includes(key));
 for(const [message,cause] of [["DNS resolve host","dns"],["TLS certificate","tls"],["network connection","network"],["redirect disallowed","redirect"]])assert.equal(transportCause(new TypeError(message)),cause)
});

import {readFileSync} from "node:fs";
test("Workers deployment explicitly enables fail-closed fetch redirect mode",()=>{
 const config=readFileSync(new URL("../wrangler.toml",import.meta.url),"utf8");
 const flags=config.match(/^compatibility_flags\s*=\s*(\[[^\n]+\])/m);assert.ok(flags,"explicit compatibility flags are required");
 assert.ok(JSON.parse(flags[1]).includes("fetch_redirect_error"));
 assert.ok(JSON.parse(flags[1]).includes("enable_request_signal"));
});
test("redirect rejection never retries or exposes API credentials",async()=>{
 let calls=0;const r=await verifyAiKey(make({...payload,mode:"response"}),(_url,opts)=>{calls++;assert.equal(opts.redirect,"error");throw new TypeError("redirect rejected "+key)});
 assert.equal(calls,1);assert.equal(r.status,502);const s=await r.text();assert.equal(JSON.parse(s).cause,"redirect");assert.ok(!s.includes(key));
});
