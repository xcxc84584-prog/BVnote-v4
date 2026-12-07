import {test} from "node:test";
import assert from "node:assert/strict";
import {CORE} from "../linkcore.js";
import {pluginMcp} from "../server/plugin-mcp.js";
const P=CORE.agentAPI.pluginMCP;
const req=(method,params={},id=1,path=P.path)=>new Request("https://test.invalid"+path,{method:"POST",body:JSON.stringify({jsonrpc:"2.0",id,method,params})});
test("unauthorized request fails closed",async()=>assert.equal((await pluginMcp(req("tools/list"),{},null,null)).status,401));
test("negotiation and read-only tools",async()=>{const c={sub:"test",permissions:["read"]};let r=await pluginMcp(req("initialize",{protocolVersion:P.protocol}),{},null,c);assert.equal((await r.json()).result.protocolVersion,P.protocol);r=await pluginMcp(req("tools/list"),{},null,c);assert.deepEqual((await r.json()).result.tools.map(t=>t.name),["status","list","metadata","read","download_chunk","manual","invoke","invoke_batch"]);r=await pluginMcp(req("tools/call",{name:"trash",arguments:{id:"x"}}),{},null,c);assert.equal((await r.json()).result.isError,true)});
test("unknown method is rejected",async()=>assert.equal((await (await pluginMcp(req("unknown"),{},null,{sub:"test"})).json()).error.code,-32601));
