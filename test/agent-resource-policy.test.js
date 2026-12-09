import test from "node:test";
import assert from "node:assert/strict";
import {autonomyPolicy,resourceLimits,readResourceScale,saveResourceScale} from "../agent-autonomy.js";
import {createChatAgentAPI} from "../chat-agent-tools.js";
import {createAgentRuntime} from "../agent-runtime-tools.js";
import {makeArtifact} from "../agent-artifacts.js";
import {CORE} from "../linkcore.js";
const C=CORE.agentAPI.ai;
test("L8 removes app artifact budgets; lower levels retain independently configurable budgets",()=>{
 const storage=new Map(),adapter={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
 assert.equal(saveResourceScale("a",2,4,adapter),true);assert.equal(readResourceScale("a",2,adapter),4);assert.equal(readResourceScale("a",3,adapter),1);assert.equal(readResourceScale("b",2,adapter),1);
 assert.equal(resourceLimits(8).fileActionsMax,Infinity);assert.equal(resourceLimits(8).artifactBytes,Infinity);assert.equal(resourceLimits(2,4).fileActionsMax,4*C.fileActionsMax);assert.equal(autonomyPolicy(2,4).calls,4*autonomyPolicy(2).calls);assert.equal(autonomyPolicy(8,4).calls,null);
});
test("failed creates do not consume successful operations, L8 exceeds six files but not permissions",async()=>{
 let attempts=0,allowed=true;const create=limits=>createChatAgentAPI({rows:[],limits,canWrite:()=>allowed,mutate:async()=>{if(++attempts<=7)throw Error("write failed");return {rows:[]}}});
 const bounded=create(resourceLimits(1));for(let i=0;i<7;i++)await assert.rejects(bounded.call("create_attachment",{name:"a.md",content:"x"}),/write failed/);
 for(let i=0;i<C.fileActionsMax;i++)await bounded.call("create_attachment",{name:"a.md",content:"x"});await assert.rejects(bounded.call("create_attachment",{name:"a.md",content:"x"}),/file_action_limit/);
 const free=create(resourceLimits(8));for(let i=0;i<10;i++)await free.call("create_attachment",{name:"a.md",content:"x"});allowed=false;await assert.rejects(free.call("create_attachment",{name:"a.md",content:"x"}),/file_permission_denied/);
});
test("L8 staged Markdown exceeds previous text limit",async()=>{
 const limits=resourceLimits(8),written=[];const runtime=createAgentRuntime({api:{call:async(name,args)=>{written.push(args);return {ok:true}}},fileActions:true,limits,id:()=>"s"});
 const stage=await runtime.call("artifact_start",{name:"svg.md"});let offset=0;const chunk="x".repeat(16000);for(let i=0;i<18;i++){const result=await runtime.call("artifact_append",{session:stage.session,offset,content:chunk});offset=result.offset}
 await runtime.call("artifact_finish",{session:stage.session});assert.ok(written[0].content.length>C.artifactChars);assert.equal((await makeArtifact(written[0],{limits})).blob.size,offset);
 await assert.rejects(makeArtifact(written[0]),/artifact_text_limit/);
});
