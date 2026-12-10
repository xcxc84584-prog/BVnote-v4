import test from "node:test";
import assert from "node:assert/strict";
import {createChatAgentAPI,chatAgentTools} from "../chat-agent-tools.js";
import {createMcpChannel,runAgentTurn} from "../agent-channel.js";
import {CORE} from "../linkcore.js";
import {readFileSync} from "node:fs";
const rows=[{id:"a",kind:"text",text:"Bayes theorem",createdAt:"2026-12-01"},{id:"b",kind:"file",name:"notes.txt",mime:"text/plain",size:5,createdAt:"2026-12-02"},{id:"c",kind:"file",name:"image.png",mime:"image/png",size:5,createdAt:"2026-12-03"}];
test("scoped chat tool metadata, search, read and file limits",async()=>{
 let valid=true;const logs=[],api=createChatAgentAPI({rows,valid:()=>valid,readAttachment:()=>new Blob(["hello"]),record:(...x)=>logs.push(x)});
 assert.equal((await api.call("list_entries")).items[0].id,"c");
 assert.equal((await api.call("search_entries",{query:"bayes"})).items[0].id,"a");
 assert.equal((await api.call("read_entry",{id:"a"})).text,"Bayes theorem");
 assert.equal((await api.call("read_attachment",{id:"b"})).text,"hello");
 await assert.rejects(api.call("read_entry",{id:"other-room"}),/not_found/);
 await assert.rejects(api.call("read_entry",{id:"a",path:"other"}),/invalid_argument/);
 await assert.rejects(api.call("read_attachment",{id:"c"}),/unsupported_attachment/);
 valid=false;await assert.rejects(api.call("read_entry",{id:"a"}),/scope_expired/);
 assert.ok(!JSON.stringify(logs).includes("Bayes theorem"));
});
test("MCP channel drives multiple tool rounds and replays reasoning",async()=>{
 const api=createChatAgentAPI({rows}),channel=createMcpChannel(api,chatAgentTools);let n=0;
 const result=await runAgentTurn({prompt:"Find Bayes",channel,request:async input=>{
 if(n++===0)return {output:[{type:"reasoning",encrypted_content:"opaque"},{type:"function_call",name:"search_entries",call_id:"1",arguments:'{"query":"Bayes"}'}]};
 assert.ok(input.some(x=>x.type==="reasoning"));assert.ok(input.some(x=>x.type==="function_call_output"&&x.output.includes("Bayes")));
 return {status:"completed",output:[{type:"message",content:[{type:"output_text",text:"Found it"}]}]};
 }});
 assert.equal(result,"Found it");
});
test("cancellation prevents tool execution after an outstanding response",async()=>{
 const abort=new AbortController();let called=false;const pending=runAgentTurn({prompt:"x",signal:abort.signal,channel:{call(){called=true}},request:async()=>{abort.abort();return {output:[{type:"function_call",name:"read_entry",call_id:"1",arguments:"{}"}]}}});
 await assert.rejects(pending,/cancelled/);assert.equal(called,false);
});
test("configuration gating and persist-after-user-send wiring",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const w=read("workspace.js"),h=read("index.html"),a=read("ai-agent-config.js");
 assert.match(w,/aiConfig\?\.open\(\(\)=>\{\s*if\(token!==generation\|\|!agentReady\(\)\)return;\s*paintAgent\(\);return composerActions\.openAgent\(\)/);
 assert.match(w,/result\.ok&&token===generation&&wantsAgent/);
 assert.match(w,/agentEnabled=false;agentFiles=false;cancelAgent\("route"\)/);
 assert.match(h,/id="wsAgentResponseToggle"/);
 assert.match(a,/sessionKey=secret/);assert.doesNotMatch(a,/localStorage|sessionStorage/);assert.match(a,/vault.save\(owner,secret\)/);
 assert.ok(CORE.agentAPI.ai.toolRounds>1);
});

test("key configuration success dialog requires verified and persisted key, not restore",()=>{const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");const a=read("ai-agent-config.js"),h=read("index.html"),l=read("language.js");assert.match(h,/id="aiAgentSuccessDialog"[^>]*aria-labelledby="aiAgentSuccessTitle"/);assert.match(a,/if\(saved&&active\(id\)\)\{configurationSaved=true;showSavedSuccess\(chain\)/);assert.ok(a.indexOf("await vault.save(owner,secret)")<a.indexOf("if(saved&&active(id)){configurationSaved=true;showSavedSuccess(chain)"));assert.doesNotMatch(a.slice(a.indexOf("async function restore("),a.indexOf("function open(")),/showSavedSuccess/);assert.match(a,/successOK.onclick=\(\)=>successDialog.close\(\)/);assert.match(a,/record\("ui","ai_agent_config_success"/);const m=l.match(/const aiSuccessKeys=(\[[^\n]+?\]),aiSuccessWords=(\{[^\n]+\});/);assert.ok(m);const keys=JSON.parse(m[1]);for(const words of Object.values(JSON.parse(m[2])))assert.equal(words.length,keys.length);assert.equal(Object.keys(JSON.parse(m[2])).length,6)});

test("autonomy L1 reserves a tool-free final call and L8 exceeds L1",async()=>{
 for(const level of [1,8]){let requests=0,tools=0,finals=0;const result=await runAgentTurn({prompt:"x",level,channel:{call:async()=>++tools},request:async(input,signal,{finalize})=>{requests++;if(finalize)finals++;if(finalize||requests===10)return {status:"completed",output:[{type:"message",content:[{type:"output_text",text:"done"}]}]};return {output:[{type:"function_call",name:"read_entry",call_id:String(requests),arguments:JSON.stringify({id:requests})}]}}});assert.equal(result,"done");assert.equal(tools,level===1?8:9);assert.equal(finals,level===1?1:0)}
});
test("finite autonomy detects repeated results while L8 does not",async()=>{for(const level of [1,8]){let n=0,tools=0,finalized=false;await runAgentTurn({prompt:"x",level,channel:{call:async()=>{tools++;return {same:true}}},request:async(input,signal,{finalize})=>{n++;if(finalize||n===6){finalized=finalize;return {status:"completed",output:[{type:"message",content:[{type:"output_text",text:"done"}]}]}}return {output:[{type:"function_call",name:"read_entry",call_id:String(n),arguments:"{}"}]}}});assert.equal(tools,level===1?3:5);assert.equal(finalized,level===1)}});

test("interrupted model round resumes exact input without replaying tools",async()=>{const {runAgentTurn,agentError}=await import("../agent-channel.js");let tools=0,requests=0,paused=0;let before;const text=await runAgentTurn({prompt:"test",channel:{call:async()=>{tools++;return {ok:true}}},onInterrupted:async e=>{assert.equal(e.code,"network_error");paused++},request:async input=>{requests++;if(requests===1)return {status:"completed",output:[{type:"function_call",name:"write",arguments:"{}",call_id:"one"}]};if(requests===2){before=JSON.stringify(input);throw agentError("network_error")}assert.equal(JSON.stringify(input),before);return {status:"completed",output:[{type:"message",content:[{type:"output_text",text:"done"}]}]}}});assert.equal(text,"done");assert.equal(tools,1);assert.equal(paused,1);assert.equal(requests,3)});
