import test from "node:test";
import assert from "node:assert/strict";
import {permittedTools,pluginMcp} from "../server/plugin-mcp.js";
import {validateGrant} from "../server/agent-storage.js";
import {CORE} from "../linkcore.js";
const claims={role:"plugin_mcp",scope:"root",sub:"owner",permissions:["read"]};
const path=CORE.agentAPI.pluginMCP.apiPath;
const request=(name,args)=>new Request(CORE.apiOrigin+path,{method:"POST",body:JSON.stringify({name,arguments:args})});
test("remote diagnostics require explicit plugin execution permission",async()=>{
 assert.equal(permittedTools(claims).some(t=>t.name==="ps_execute"),false);
 const allowed={...claims,permissions:["read","execute"]};
 assert.ok(validateGrant(allowed));
 assert.equal(validateGrant({...allowed,role:"agent_storage"}),null);
 assert.equal(permittedTools(allowed).filter(t=>t.name.startsWith("ps_")).length,6);
 assert.equal((await pluginMcp(request("ps_execute",{}),{},null,claims)).status,403);
 const deviceId="00000000-0000-4000-8000-000000000001";
 for(const args of [{deviceId,command:"version",confirm:false},{deviceId,command:"unknown",confirm:true}]){
 assert.equal((await pluginMcp(request("ps_execute",args),{},null,allowed)).status,400);
 }
});
test("initial download schema does not require a version",()=>{
 const tool=permittedTools(claims).find(t=>t.name==="download_chunk");
 assert.deepEqual(tool.inputSchema.required,["id","offset"]);
});

test("MCP status identifies the deployed version and actual authorized remote catalog",async()=>{const c={...claims,folder:"root",permissions:["read","write","trash","execute"]};const sql=async()=>[{folder_id:"root",folder_name:"ClusterNote"}];const res=await pluginMcp(request("status",{}),{REMOTE_AGENT:{}},sql,c);assert.equal(res.status,200);const data=await res.json();assert.equal(data.version,CORE.version);assert.equal(data.mcp.toolCount,20);assert.equal(data.mcp.executionAuthorized,true);assert.equal(data.mcp.remoteConfigured,true);assert.ok(data.mcp.tools.includes("ps_execute"));});
