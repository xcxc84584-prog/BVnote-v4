import test from "node:test";
import assert from "node:assert/strict";
import {runtimeToolsForChat,createAgentRuntime} from "../agent-runtime-tools.js";
test("API runtime only advertises Pro tools with explicitly supplied scoped access",async()=>{
 assert.equal(runtimeToolsForChat(true,true,false).some(t=>t.name==="pro_list"),false);
 assert.equal(runtimeToolsForChat(false,true,false,true).some(t=>t.name==="pro_replace_text"),false);
 assert.equal(runtimeToolsForChat(true,true,false,true).some(t=>t.name==="pro_replace_text"),true);
 let writes=0,confirmed=false,allowed=true;
 const scope={list:async()=>({nodes:[{id:"x"}],cursor:null}),read:async()=>new Blob(["old"],{type:"text/plain"}),replace:async(id,blob,revision)=>{writes++;assert.equal(await blob.text(),"new");assert.equal(revision,2);return {id,revision:3}}};
 const runtime=createAgentRuntime({api:{call(){throw Error("unexpected")}},authorize:async()=>allowed,fileActions:true,proAccess:scope,confirmCommand:async()=>confirmed});
 assert.equal((await runtime.call("pro_list")).nodes[0].id,"x");
 assert.equal((await runtime.call("pro_read_text",{id:"x"})).text,"old");
 await assert.rejects(runtime.call("pro_replace_text",{id:"x",revision:2,content:"new"}),/user_denied/);
 confirmed=true;assert.equal((await runtime.call("pro_replace_text",{id:"x",revision:2,content:"new"})).state,"pending");
 allowed=false;await assert.rejects(runtime.call("pro_list"),/developer_required/);assert.equal(writes,1);
});
