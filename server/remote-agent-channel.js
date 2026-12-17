import {boardRequest} from "./aci-service.js";
import {neon} from "@neondatabase/serverless";
import {CORE} from "../linkcore.js";
import {emptyPolicy,hasFullPowerShellGrant} from "../agent-permission-policy.js";
import {REMOTE_AGENT as C,TRANSFER_PROFILE as P,REPOSITORY_AGENT,PATH_AGENT,validRemoteId,validRemoteCredential,parseRemoteMessage} from "../remote-agent-protocol.js";
import {authenticateRemoteDevice,credentialDigest} from "./remote-device-grants.js";
export const REMOTE_PATHS=Object.freeze({connect:C.paths.connect,task:C.paths.task,status:C.paths.status});
const protocol="cluster-remote-v1";
const json=(v,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error,status)=>json({error},status);
const stub=(env,owner,id)=>env.REMOTE_AGENT.get(env.REMOTE_AGENT.idFromName(JSON.stringify([owner,id])));
export async function invalidateRemote(env,owner,id){if(!env.REMOTE_AGENT)throw Error("remote_unavailable");const res=await stub(env,owner,id).fetch("https://internal/invalidate",{method:"POST"});if(!res.ok)throw Error("remote_invalidation_failed")}
export async function routeRemote(req,env,sql,claims){
 if(!env.REMOTE_AGENT)return fail("remote_unavailable",503);
 const u=new URL(req.url);
 if(u.pathname===REMOTE_PATHS.connect){
  if(req.method!=="GET"||req.headers.get("Upgrade")?.toLowerCase()!=="websocket")return fail("upgrade_required",426);
  const owner=u.searchParams.get("owner"),id=u.searchParams.get("device");
  const offers=(req.headers.get("Sec-WebSocket-Protocol")||"").split(",").map(x=>x.trim());
  const credential=offers.find(x=>x.startsWith("credential."))?.slice(11);
  if(!owner||owner.length>160||!validRemoteId(id)||!validRemoteCredential(credential)||!offers.includes(protocol)||!await authenticateRemoteDevice(sql,owner,id,credential))return fail("unauthorized",401);
  return stub(env,owner,id).fetch("https://internal/connect",{headers:{Upgrade:"websocket","X-Remote-Owner":owner,"X-Remote-Device":id,"X-Remote-Digest":await credentialDigest(credential),"X-Remote-Recovery":u.searchParams.get("recovery")==="1"?"1":"0","X-Remote-Capacity":u.searchParams.get("capacity")===String(P.revision)?String(P.revision):"1"}});
 }
 if(!claims?.sub)return fail("unauthorized",401);
 if(req.method!=="POST")return fail("method_not_allowed",405);
 if(Number(req.headers.get("Content-Length"))>C.maxMessageBytes)return fail("too_large",413);
 const raw=await req.text();if(new TextEncoder().encode(raw).length>C.maxMessageBytes)return fail("too_large",413);
 let b;try{b=JSON.parse(raw)}catch{return fail("invalid_json",400)}
 if(!validRemoteId(b?.deviceId))return fail("invalid_device",400);
 const target=stub(env,claims.sub,b.deviceId);
 if(u.pathname===REMOTE_PATHS.status)return target.fetch("https://internal/status");
 if(u.pathname!==REMOTE_PATHS.task)return fail("unknown_operation",404);
 if(b.operation==="ps_execute_full")return fail("invalid_operation",400);
 let operation=b.operation,full=false;
 const repository=Object.hasOwn(REPOSITORY_AGENT.schemas,operation);let taskArguments=b.arguments??{};
 if(operation==="workspace_roots"){if(claims.role!=="user"&&(claims.role!=="plugin_mcp"||!claims.permissions?.includes("read")||!claims.permissions.includes(CORE.agentAPI.pluginMCP.executePermission)))return fail("forbidden",403);if(!taskArguments||typeof taskArguments!=="object"||Array.isArray(taskArguments)||Object.keys(taskArguments).length)return fail("invalid_arguments",400);try{const [row]=await sql`SELECT policy FROM cn_agent_permission_policies WHERE owner=${claims.sub} AND scope=${"root"}`;if(!hasFullPowerShellGrant(row?.policy))return fail("full_permission_required",403)}catch{return fail("permission_service_unavailable",503)}}
 if(Object.hasOwn(PATH_AGENT.schemas,operation)){
  if(claims.role!=="user"&&(claims.role!=="plugin_mcp"||!claims.permissions?.includes(CORE.agentAPI.pluginMCP.executePermission)||!claims.permissions.includes("read")||!claims.permissions.includes(PATH_AGENT.permissions[operation])))return fail("forbidden",403);
  const schema=PATH_AGENT.schemas[operation];if(!taskArguments||typeof taskArguments!=="object"||Array.isArray(taskArguments)||Object.keys(taskArguments).some(k=>!Object.hasOwn(schema,k)||(schema[k].type==="integer"?!Number.isSafeInteger(taskArguments[k]):typeof taskArguments[k]!==schema[k].type))||PATH_AGENT.required[operation].some(k=>!Object.hasOwn(taskArguments,k))||operation==="fs_delete"&&taskArguments.confirm!==true)return fail("invalid_arguments",400);
  if(operation==="fs_read"){if(taskArguments.length!==undefined&&(taskArguments.length<1||taskArguments.length>C.pathChunkBytes))return fail("invalid_range",400);taskArguments={...taskArguments,length:taskArguments.length??P.legacy.fsBytes}}if(operation==="fs_upload_chunk"&&taskArguments.content.length>Math.ceil(C.pathChunkBytes/3)*4)return fail("too_large",413);
  taskArguments={...taskArguments,ctlActor:claims.role==="plugin_mcp"?"plugin:"+claims.sub+":"+String(claims.jti||""):"user:"+claims.sub};
 }
 if(repository){
  if(claims.role!=="user"&&(claims.role!=="plugin_mcp"||!claims.permissions?.includes(CORE.agentAPI.pluginMCP.executePermission)||!claims.permissions.includes("read")||!claims.permissions.includes(REPOSITORY_AGENT.permissions[operation])))return fail("forbidden",403);
  const schema=REPOSITORY_AGENT.schemas[operation];if(!taskArguments||typeof taskArguments!=="object"||Array.isArray(taskArguments)||Object.keys(taskArguments).some(k=>!Object.hasOwn(schema,k)||(schema[k].type==="integer"?!Number.isSafeInteger(taskArguments[k]):typeof taskArguments[k]!==schema[k].type))||REPOSITORY_AGENT.required[operation].some(k=>!Object.hasOwn(taskArguments,k))||operation==="repo_delete"&&taskArguments.confirm!==true)return fail("invalid_arguments",400);
  if(operation==="repo_read_attachment"&&taskArguments.length===undefined)taskArguments={...taskArguments,length:P.legacy.repoBytes};
  let name="Local Agent";if(claims.role==="plugin_mcp"){name="Agent "+String(claims.jti||"").slice(0,8);try{const [client]=await sql`SELECT c.redirect_uri FROM cn_plugin_oauth_refresh r JOIN cn_plugin_oauth_clients c ON c.id=r.client_id WHERE r.grant_id=${claims.jti}::uuid LIMIT 1`;const oauth=CORE.agentAPI.pluginMCP.oauth;const provider=client?.redirect_uri===oauth.callback?"ChatGPT":client?.redirect_uri===oauth.claudeCallback?"Claude":null;if(provider)name=provider+" · "+String(claims.jti||"").slice(0,8)}catch{}}
  taskArguments={...taskArguments,agentIdentity:name};
 }
 if(operation.startsWith("ps_")){if(claims.role!=="user"&&(claims.role!=="plugin_mcp"||!claims.permissions?.includes(CORE.agentAPI.pluginMCP.executePermission)))return fail("forbidden",403);if(!taskArguments||typeof taskArguments!=="object"||Array.isArray(taskArguments))return fail("invalid_arguments",400);const allowed=operation==="ps_execute"?["command","parallel","cwd","session"]:["ps_status","ps_session_list"].includes(operation)?[]:operation==="ps_session_close"?["session"]:operation==="ps_history"?["offset","limit"]:operation==="ps_task_output"?["id","offset"]:["id"];if(Object.keys(taskArguments).some(k=>!allowed.includes(k)))return fail("invalid_arguments",400)}
 const rawCommand=operation==="ps_execute"&&!Object.hasOwn(CORE.agentAPI.powershellExecution.commands,b.arguments?.command);
 if(operation==="ps_execute"&&(b.confirm!==true||typeof b.arguments?.command!=="string"||!b.arguments.command.trim()||Object.keys(taskArguments).some(k=>!["command","parallel","cwd","session"].includes(k))||taskArguments.parallel!==undefined&&typeof taskArguments.parallel!=="boolean"||taskArguments.cwd!==undefined&&typeof taskArguments.cwd!=="string"||taskArguments.session!==undefined&&typeof taskArguments.session!=="string"))return fail("confirmation_required",409);
 if(operation==="ps_execute"||operation==="ps_status"){
  try{const [row]=await sql`SELECT policy FROM cn_agent_permission_policies WHERE owner=${claims.sub} AND scope=${"root"}`;full=hasFullPowerShellGrant(row?.policy)}catch{if(rawCommand)return fail("permission_service_unavailable",503)}
  if(rawCommand&&!full)return fail("full_permission_required",403);
  if(operation==="ps_execute"){taskArguments={...taskArguments,recordRequired:true,recordAllowed:claims.role==="user"||claims.role==="plugin_mcp"&&claims.permissions?.includes("write")&&claims.permissions.includes("read"),agentIdentity:claims.role==="plugin_mcp"?"Agent · "+String(claims.jti||"").slice(0,8):"Local Agent"};if(full)operation="ps_execute_full"}
 }
 if(operation.startsWith("ps_"))taskArguments={...taskArguments,ctlActor:claims.role==="plugin_mcp"?"plugin:"+claims.sub+":"+String(claims.jti||""):"user:"+claims.sub};
 if(b.requestId!==undefined&&(b.operation!=="ps_execute"||!validRemoteId(b.requestId)))return fail("invalid_request_id",400);
 let task;try{task=parseRemoteMessage(JSON.stringify({version:C.version,type:"task",id:b.requestId??crypto.randomUUID(),operation,arguments:taskArguments}))}catch{return fail("invalid_operation",400)}
 const response=await target.fetch("https://internal/task",{method:"POST",headers:b.requestId?{"X-Recovery-Required":"1"}:{},body:JSON.stringify(task)});
 if(b.operation==="ps_status"&&response.ok){const value=await response.json();if(value?.value&&value.ok){const supported=Object.hasOwn(value.value,"fullCommandAuthorized"),ready=full&&supported&&value.value.fullCommandAuthorized===true;const modern=Object.hasOwn(value.value,"engineReady"),authorized=ready||(!value.value.fullCommandAuthorized&&!!value.value.authorized),recordAllowed=claims.role==="user"||claims.permissions?.includes("read")&&claims.permissions?.includes("write");value.value={...value.value,fullCommandAuthorized:ready,...(modern?{authorized,executionReady:authorized&&value.value.engineReady&&value.value.auditReady&&recordAllowed,authorizationRequired:!authorized}:{executionReady:ready||value.value.executionReady,authorizationRequired:!(ready||value.value.executionReady)})}};return json(value,response.status)}
 return response;
}
export class RemoteAgentChannel{
 constructor(state,env){this.boardStorage=state?.storage;this.env=env;this.connection=null;this.pending=new Map();this.lastSeen=0;}
 async heartbeat(c){
  if(!c)return null;
  const sql=neon(this.env.DATABASE_URL);
  const [row]=await sql`SELECT d.device_id,p.revision,p.policy FROM cn_remote_devices d LEFT JOIN cn_agent_permission_policies p ON p.owner=d.owner AND p.scope=${"root"} WHERE d.owner=${c.owner} AND d.device_id=${c.id}::uuid AND d.digest=${c.digest} AND d.revoked_at IS NULL AND (d.expires_at IS NULL OR d.expires_at>now())`;
  return row??null;
 }
 async valid(c){
  if(!c)return false;
  try{const sql=neon(this.env.DATABASE_URL);const rows=await sql`SELECT device_id FROM cn_remote_devices WHERE owner=${c.owner} AND device_id=${c.id}::uuid AND digest=${c.digest} AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())`;return rows.length===1}catch{return null}
 }
 disconnect(c,reason="device_offline"){
  if(this.connection!==c)return;
  this.connection=null;try{c.ws.close(["grant_revoked","invalid_message","connection_replaced"].includes(reason)?1008:1012,reason)}catch{}
  for(const [id,p] of this.pending){clearTimeout(p.timer);p.resolve(json({id,ok:false,error:reason,outcome:"unknown"},503));this.pending.delete(id)}
 }
 async fetch(req){
  const path=new URL(req.url).pathname;
  if(path==="/aci")return boardRequest(this.boardStorage,req);
  if(path==="/connect"){
   const c={owner:req.headers.get("X-Remote-Owner"),id:req.headers.get("X-Remote-Device"),digest:req.headers.get("X-Remote-Digest"),recovery:req.headers.get("X-Remote-Recovery")==="1",expanded:req.headers.get("X-Remote-Capacity")===String(P.revision)};
   if(!await this.valid(c))return fail("unauthorized",401);
   if(this.connection)this.disconnect(this.connection,"connection_replaced");
   const pair=new WebSocketPair();const [client,ws]=Object.values(pair);c.ws=ws;ws.accept();this.connection=c;this.lastSeen=Date.now();
   ws.addEventListener("message",event=>{void this.receive(c,event.data)});
   ws.addEventListener("close",()=>this.disconnect(c));ws.addEventListener("error",()=>this.disconnect(c));
   return new Response(null,{status:101,webSocket:client,headers:{"Sec-WebSocket-Protocol":protocol}});
  }
  const c=this.connection;
  if(path==="/invalidate"){if(c){const valid=await this.valid(c);if(valid!==true)this.disconnect(c,valid===false?"grant_revoked":"device_offline");if(valid===null)return fail("permission_service_unavailable",503)}return json({ok:true})}
  const valid=c?await this.valid(c):null;if(c&&valid!==true)this.disconnect(c,valid===false?"grant_revoked":"device_offline");else if(c&&Date.now()-this.lastSeen>C.heartbeatMs*3)this.disconnect(c,"device_stale");
  if(path==="/status")return json({online:!!this.connection,lastSeen:this.lastSeen||null,pending:this.pending.size,capacity:c?.expanded?C.maxPending:P.legacy.pending,transferProfile:c?.expanded?P.revision:1,fsChunkBytes:c?.expanded?P.fsBytes:P.legacy.fsBytes,repoChunkBytes:c?.expanded?P.repoBytes:P.legacy.repoBytes});
  if(path!=="/task")return fail("not_found",404);
  if(!c||this.connection!==c)return fail("device_offline",503);
  if(req.headers.get("X-Recovery-Required")==="1"&&!c.recovery)return fail("runtime_upgrade_required",409);
  const capacity=c.expanded?C.maxPending:P.legacy.pending;
  if(this.pending.size>=capacity)return fail("task_busy",429);
 let task;try{task=parseRemoteMessage(await req.text());if(task.type!=="task")throw Error()}catch{return fail("invalid_task",400)}
  if(this.connection!==c)return fail("device_offline",503);
  if(this.pending.size>=capacity||this.pending.has(task.id))return fail("task_busy",429);
  // Do not send oversized frames or request large replies from a legacy agent.
  if(!c.expanded&&(new TextEncoder().encode(JSON.stringify(task)).length>P.legacy.frameBytes||(task.operation==="fs_read"&&task.arguments.length>P.legacy.fsBytes)||(task.operation==="repo_read_attachment"&&task.arguments.length>P.legacy.repoBytes)))return fail("runtime_upgrade_required",409);
  return new Promise(resolve=>{
   const start=Date.now();const timer=setTimeout(()=>{this.pending.delete(task.id);resolve(json({id:task.id,ok:false,error:"task_timeout",outcome:"unknown"},504));console.info("remote_agent_task",{trace:task.id,status:504,durationMs:Date.now()-start})},C.taskTimeoutMs);
   this.pending.set(task.id,{resolve,timer,start});
   console.info("remote_agent_dispatch",{trace:task.id,operation:task.operation,pending:this.pending.size});
   try{c.ws.send(JSON.stringify(task))}catch{this.disconnect(c)}
  });
 }
 async receive(c,raw){
  if(this.connection!==c)return;
  let m;try{m=parseRemoteMessage(raw)}catch{this.disconnect(c,"invalid_message");return}
  let heartbeatRow=null;
  if(m.type==="ping"&&c.recovery){
   try{heartbeatRow=await this.heartbeat(c)}catch{this.disconnect(c,"device_offline");return}
   if(!heartbeatRow){this.disconnect(c,"grant_revoked");return}
  }else{
   const valid=await this.valid(c);if(valid!==true){this.disconnect(c,valid===false?"grant_revoked":"device_offline");return}
  }
  if(this.connection!==c)return;
  this.lastSeen=Date.now();
  if(m.type==="ping"){try{
   if(c.recovery){
    const frame=JSON.stringify({version:C.version,type:"policy",revision:Number(heartbeatRow.revision??0),policy:heartbeatRow.policy??emptyPolicy()});
    if(new TextEncoder().encode(frame).length>C.maxMessageBytes)throw Error("policy_too_large");
    c.ws.send(frame);
   }
   c.ws.send(JSON.stringify({version:C.version,type:"pong"}))
  }catch{this.disconnect(c)}return}
  if(m.type!=="result"){this.disconnect(c,"invalid_message");return}
  const p=this.pending.get(m.id);if(!p)return;
  this.pending.delete(m.id);clearTimeout(p.timer);
  console.info("remote_agent_task",{trace:m.id,status:m.ok?200:400,durationMs:Date.now()-p.start,bytes:new TextEncoder().encode(raw).length});
  p.resolve(json({id:m.id,ok:m.ok,value:m.value},m.ok?200:400));
 }
}
