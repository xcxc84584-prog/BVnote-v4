import test from "node:test";
import assert from "node:assert/strict";
import {callPairedAgent} from "../tools/local-agent.mjs";
import {createMcpChannel} from "../agent-channel.js";
const token="a".repeat(64);
test("paired CLI uses loopback and same bearer token",async()=>{
 const value=await callPairedAgent(18765,token,"ps_version",{},async(url,opts)=>{
 assert.equal(url,"http://127.0.0.1:18765/v1/call");
 assert.equal(opts.headers.Authorization,"Bearer "+token);
 assert.equal(opts.redirect,"error");
 assert.deepEqual(JSON.parse(opts.body),{operation:"ps_version",arguments:{}});
 return Response.json({ok:true,version:"5.1"});
 });
 assert.equal(value.version,"5.1");
});
test("paired CLI rejects bad credentials and failed calls",async()=>{
 await assert.rejects(callPairedAgent(80,token,"local_status"),/invalid_port/);
 await assert.rejects(callPairedAgent(18765,"bad","local_status"),/local_token_required/);
 await assert.rejects(callPairedAgent(18765,token,"local_status",{},async()=>Response.json({error:"forbidden"},{status:403})),/forbidden/);
});
test("MCP structured read retains text fallback",async()=>{
 const value={encoding:"base64",content:"SGVsbG8="};
 const channel=createMcpChannel({call:async()=>value},[{name:"read"}]);
 const result=await channel.dispatch({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"read",arguments:{}}});
 assert.deepEqual(result.result.structuredContent,value);
 assert.deepEqual(JSON.parse(result.result.content[0].text),value);
 assert.deepEqual(await channel.call("read",{}),value);
});
