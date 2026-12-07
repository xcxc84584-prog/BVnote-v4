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
 for(const args of [{deviceId,command:"version",confirm:false},{deviceId,command:"",confirm:true}]){
 assert.equal((await pluginMcp(request("ps_execute",args),{},null,allowed)).status,400);
 }
});
test("initial download schema does not require a version",()=>{
 const tool=permittedTools(claims).find(t=>t.name==="download_chunk");
 assert.deepEqual(tool.inputSchema.required,["id","offset"]);
});

test("MCP status identifies the deployed version and actual authorized remote catalog",async()=>{const c={...claims,folder:"root",permissions:["read","write","trash","execute"]};const sql=async()=>[{folder_id:"root",folder_name:"ClusterNote"}];const res=await pluginMcp(request("status",{}),{REMOTE_AGENT:{}},sql,c);assert.equal(res.status,200);const data=await res.json();assert.equal(data.version,CORE.version);assert.equal(data.mcp.toolCount,permittedTools(c).length+3);for(const n of ["manual","invoke","invoke_batch","env_list","fs_read"])assert.ok(data.mcp.tools.includes(n));for(const name of ["repo_upload_start","repo_upload_chunk","repo_upload_status","repo_upload_finish","repo_upload_abort","repo_rag_read","repo_rag_search","repo_rag_json_summary"])assert.ok(data.mcp.tools.includes(name));assert.equal(data.mcp.executionAuthorized,true);assert.equal(data.mcp.remoteConfigured,true);assert.ok(data.mcp.tools.includes("ps_execute"));});

test("raw command schema and full policy dispatch are enforced at the remote route",async()=>{
 const c={...claims,permissions:["read","execute"]},deviceId="00000000-0000-4000-8000-000000000001",args={deviceId,command:"Get-Date | Select-Object -ExpandProperty Year",confirm:true};
 assert.equal(permittedTools(c).find(t=>t.name==="ps_execute").inputSchema.properties.command.enum,undefined);
 let dispatched;const env={REMOTE_AGENT:{idFromName:x=>x,get:()=>({fetch:async(_url,init)=>{dispatched=JSON.parse(init.body);return Response.json({ok:true,value:{id:"test"}})}})}};
 const sql=async()=>[{policy:{enabled:true,rules:[{path:"ALL",mask:15,mode:"auto",enabled:true,expiresAt:null}]}}];
 const denied=await pluginMcp(request("ps_execute",args),env,async()=>[],c);
 assert.equal(denied.status,403);assert.equal(dispatched,undefined);
 const res=await pluginMcp(request("ps_execute",args),env,sql,c);
 assert.equal(res.status,200);assert.equal(dispatched.operation,"ps_execute_full");assert.equal(dispatched.arguments.command,args.command);
});

test("workspace roots is read-only, requires plugin read and execute plus current full policy",async()=>{const c={...claims,permissions:["read","execute"]},deviceId="00000000-0000-4000-8000-000000000001";assert.ok(!permittedTools(claims).some(t=>t.name==="workspace_roots"));assert.ok(!permittedTools({...c,permissions:["execute"]}).some(t=>t.name==="workspace_roots"));const tool=permittedTools(c).find(t=>t.name==="workspace_roots");assert.deepEqual(tool.inputSchema.required,["deviceId"]);assert.equal(tool.annotations.readOnlyHint,true);let dispatched;const env={REMOTE_AGENT:{idFromName:x=>x,get:()=>({fetch:async(_url,init)=>{dispatched=JSON.parse(init.body);return Response.json({ok:true,value:{roots:[]}})}})}};const sql=async()=>[{policy:{enabled:true,rules:[{path:"ALL",mask:15,mode:"auto",enabled:true,expiresAt:null}]}}];assert.equal((await pluginMcp(request("workspace_roots",{deviceId}),env,async()=>[],c)).status,403);assert.equal(dispatched,undefined);assert.equal((await pluginMcp(request("workspace_roots",{deviceId,path:"C:\\Other"}),env,sql,c)).status,400);assert.equal((await pluginMcp(request("workspace_roots",{deviceId}),env,sql,c)).status,200);assert.equal(dispatched.operation,"workspace_roots");assert.deepEqual(dispatched.arguments,{})});

test("remote PS actor derives from signed grant; caller cannot supply a different actor",async()=>{const c={...claims,jti:"00000000-0000-4000-8000-000000000010",permissions:["read","execute"]},deviceId="00000000-0000-4000-8000-000000000001";let task;const env={REMOTE_AGENT:{idFromName:x=>x,get:()=>({fetch:async(_u,init)=>{task=JSON.parse(init.body);return Response.json({ok:true,value:{tasks:[]}})}})}};assert.equal((await pluginMcp(request("ps_history",{deviceId,ctlActor:"other"}),env,null,c)).status,400);assert.equal((await pluginMcp(request("ps_history",{deviceId}),env,null,c)).status,200);assert.equal(task.arguments.ctlActor,"plugin:owner:"+c.jti)});
