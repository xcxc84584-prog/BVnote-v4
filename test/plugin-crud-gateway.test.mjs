import test from "node:test";
import assert from "node:assert/strict";
import {permittedTools,pluginMcp} from "../server/plugin-mcp.js";
const names=permissions=>permittedTools({permissions}).map(x=>x.name);
test("existing read-only grant stays read-only",()=>assert.deepEqual(names(["read"]),["status","list","metadata","read","download_chunk"]));
test("write and trash independently scoped",()=>{
 assert.deepEqual(names(["read","write"]),["status","list","metadata","read","create","write","mkdir","download_chunk","upload_start","upload_status","upload_chunk"]);
 assert.deepEqual(names(["read","trash"]),["status","list","metadata","read","trash","download_chunk"]);
 assert.equal(names(["read","write","trash"]).length,12);
});
test("unauthorized tool call does not access storage",async()=>{
 const req=new Request("https://example.invalid/mcp",{method:"POST",body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"write",arguments:{id:"x",content:"YQ=="}}})});
 const result=await (await pluginMcp(req,{},null,{permissions:["read"]})).json();
 assert.equal(result.result.isError,true);
 assert.equal(JSON.parse(result.result.content[0].text).error,"forbidden");
});
test("trash requires explicit confirmation",async()=>{
 const req=new Request("https://example.invalid/mcp",{method:"POST",body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"trash",arguments:{id:"x",confirm:false}}})});
 const result=await (await pluginMcp(req,{},null,{permissions:["read","trash"]})).json();
 assert.equal(result.result.isError,true);
});
