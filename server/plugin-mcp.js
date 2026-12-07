import {createCTL,CTL_TOOLS} from "../agent-toolbox.js";
import {checkAgentGrant} from "./agent-grants.js";
import {CORE} from "../linkcore.js";
import {REPOSITORY_AGENT,PATH_AGENT} from "../remote-agent-protocol.js";
import {bounded,handleAgentStorage} from "./agent-storage.js";
import {handleTransfer} from "./agent-transfer.js";
import {REMOTE_PATHS,routeRemote} from "./remote-agent-channel.js";
import {REMOTE_DEVICE_PATH,remoteDeviceControl} from "./remote-device-control.js";
const P=CORE.agentAPI.pluginMCP,A=CORE.agentAPI;
const str={type:"string"},bool={type:"boolean"};
const schemas={status:{},list:{parentId:str,pageSize:{type:"integer"},pageToken:str},metadata:{id:str},read:{id:str},create:{parentId:str,name:str,content:str},write:{id:str,content:str},mkdir:{parentId:str,name:str},trash:{id:str,confirm:bool},download_chunk:{id:str,offset:{type:"integer"},length:{type:"integer"},version:str},upload_start:{parentId:str,name:str,total:{type:"integer"}},upload_status:{session:str},upload_chunk:{session:str,offset:{type:"integer"},content:str}};
const required={metadata:["id"],read:["id"],create:["name","content"],write:["id","content"],mkdir:["name"],trash:["id","confirm"],download_chunk:["id","offset"],upload_start:["name","total"],upload_status:["session"],upload_chunk:["session","offset","content"]};
const remoteSchemas={workspace_roots:{deviceId:str},remote_devices:{},remote_status:{deviceId:str},ps_status:{deviceId:str},ps_execute:{deviceId:str,command:{type:"string"},confirm:bool,parallel:bool,cwd:str,session:str},ps_session_list:{deviceId:str},ps_session_close:{deviceId:str,session:str},ps_task_status:{deviceId:str,id:str},ps_task_output:{deviceId:str,id:str,offset:{type:"integer"}},ps_cancel:{deviceId:str,id:str},ps_history:{deviceId:str,offset:{type:"integer"},limit:{type:"integer"}}};
const repoSchemas=Object.fromEntries(Object.entries(REPOSITORY_AGENT.schemas).map(([name,props])=>[name,{deviceId:str,...props}]));
const pathSchemas=Object.fromEntries(Object.entries(PATH_AGENT.schemas).map(([name,props])=>[name,{deviceId:str,...props}]));
Object.assign(remoteSchemas,repoSchemas,pathSchemas);
Object.assign(schemas,remoteSchemas);
for(const [name,props] of Object.entries(remoteSchemas))required[name]=Object.keys(props).filter(k=>!["offset","limit","parallel","cwd"].includes(k)&&!(name==="ps_execute"&&k==="session"));
for(const [name,keys] of Object.entries(REPOSITORY_AGENT.required))required[name]=["deviceId",...keys];
for(const [name,keys] of Object.entries(PATH_AGENT.required))required[name]=["deviceId",...keys];
const pathTool=name=>Object.hasOwn(pathSchemas,name);
const repository=name=>Object.hasOwn(repoSchemas,name);
const remote=name=>Object.hasOwn(remoteSchemas,name);
const allowed=(claims,name)=>remote(name)?claims?.role==="plugin_mcp"&&claims.permissions?.includes(P.executePermission)&&(name!=="workspace_roots"||claims.permissions.includes("read"))&&(!repository(name)||claims.permissions.includes(REPOSITORY_AGENT.permissions[name])&&claims.permissions.includes("read"))&&(!pathTool(name)||claims.permissions.includes(PATH_AGENT.permissions[name])&&claims.permissions.includes("read")):claims?.permissions?.includes(A.operations[name]);
export const permittedTools=claims=>Object.keys(schemas).filter(name=>allowed(claims,name)).map(name=>({name,description:(name==="workspace_roots"?"List currently open authorized Explorer roots: ":repository(name)?"Authorized local repository: ":remote(name)?"Authorized PowerShell (raw commands require active 1111_ALL_auto): ":"Authorized storage: ")+name+(["create","write"].includes(name)?" (base64 file content)":""),inputSchema:{type:"object",properties:schemas[name],required:required[name]??[],additionalProperties:false},annotations:{readOnlyHint:repository(name)?REPOSITORY_AGENT.permissions[name]==="read":pathTool(name)?PATH_AGENT.permissions[name]==="read"&&!["env_add","env_remove"].includes(name):remote(name)?!["ps_execute","ps_cancel","ps_session_close"].includes(name):A.operations[name]==="read",destructiveHint:["write","trash","ps_execute","ps_cancel","ps_session_close","repo_delete","fs_write","fs_delete"].includes(name),openWorldHint:true}}));
export async function pluginMcp(req,env,sql,claims){
 const trace=crypto.randomUUID(),start=Date.now();let status=500;
 const reply=(data,s=200)=>{status=s;return Response.json(data,{status:s,headers:{"Cache-Control":"no-store"}})};
 const rpc=(id,result)=>reply({jsonrpc:"2.0",id,result});
 const error=(id,code,message)=>reply({jsonrpc:"2.0",id,error:{code,message}});
 try{
 if(!claims)return reply({error:"unauthorized"},401);
 if(req.method!=="POST"){status=405;return new Response(null,{status:405,headers:{"Allow":"POST","Cache-Control":"no-store"}})}
 let b;try{b=JSON.parse(new TextDecoder().decode(await bounded(req.body,Math.ceil(A.chunkBytes/3)*4+A.maxBodyBytes)))}catch(e){return reply({error:e.status===413?"too_large":"invalid_json"},e.status===413?413:400)}
 if(!b||typeof b!=="object"||Array.isArray(b))return reply({error:"invalid_request"},400);
 const api=new URL(req.url).pathname===P.apiPath;
 const invoke=async(name,args)=>{
 if(!Object.hasOwn(schemas,name)||!args||typeof args!=="object"||Array.isArray(args))return {error:"invalid_operation"};
 if(!allowed(claims,name))return {status:403,data:{error:"forbidden"}};
 if(Object.keys(args).some(k=>!Object.hasOwn(schemas[name],k)||(schemas[name][k].type==="integer"?!Number.isSafeInteger(args[k]):typeof args[k]!==schemas[name][k].type))||(required[name]??[]).some(k=>!Object.hasOwn(args,k))||(["trash","repo_delete","fs_delete"].includes(name)&&args.confirm!==true))return {error:"invalid_arguments"};
 if(remote(name)){
  if(name==="ps_execute"&&(args.confirm!==true||!args.command.trim()))return {status:400,data:{error:"invalid_command_or_confirmation"}};
  const {deviceId,confirm,...parameters}=args;if(name==="repo_delete"||name==="fs_delete")parameters.confirm=confirm;
  const path=name==="remote_devices"?REMOTE_DEVICE_PATH:name==="remote_status"?REMOTE_PATHS.status:REMOTE_PATHS.task;
  const payload=name==="remote_devices"?{action:"list"}:name==="remote_status"?{deviceId}:{deviceId,operation:name,arguments:parameters,confirm};
  const request=new Request(new URL(path,req.url),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const response=name==="remote_devices"?await remoteDeviceControl(request,sql,claims):await routeRemote(request,env,sql,claims);
  return {status:response.status,data:await response.json()};
 }
 const request=new Request(new URL(A.basePath+"/"+name,req.url),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(args)});
 const r=A.transferOperations.includes(name)?await handleTransfer(request,env,sql,claims,name):await handleAgentStorage(request,env,sql,claims);const data=await r.json();if(name==="status"&&r.ok){const tools=[...permittedTools(claims),...CTL_TOOLS].map(t=>t.name);return {status:r.status,data:{...data,version:CORE.version,mcp:{tools,toolCount:tools.length,executionAuthorized:allowed(claims,"ps_execute"),remoteConfigured:!!env.REMOTE_AGENT}}}}return {status:r.status,data};
 };
 const available=permittedTools(claims);const ctl=createCTL({tools:available,signal:req.signal,call:async(name,args)=>{if(claims.jti&&Number.isFinite(claims.exp)&&claims.exp<=Date.now()/1000)throw Object.assign(Error("grant_expired"),{code:"grant_expired"});if(claims.jti&&!await checkAgentGrant(sql,claims))throw Object.assign(Error("forbidden"),{code:"forbidden"});const r=await invoke(name,args);if(!r.status||r.status>=400||r.data?.ok===false)throw Object.assign(Error("operation_failed"),{code:r.data?.error||r.error||"operation_failed"});return r.data},record:details=>console.info("ctl_task",{trace,...details})});
 const dispatch=async(name,args)=>{if(CTL_TOOLS.some(t=>t.name===name)){try{if(!available.length)return {status:403,data:{error:"forbidden"}};const data=await ctl.call(name,args);return {status:200,data}}catch(e){return {status:400,data:{error:e.code||"ctl_failed"}}}}return invoke(name,args)};
 if(api){const result=await dispatch(b.name,b.arguments??{});return reply(result.data??result,result.status??400)}
 const id=b.id??null;
 if(b.jsonrpc!=="2.0"||typeof b.method!=="string")return error(id,-32600,"Invalid Request");
 if(!Object.hasOwn(b,"id")){status=202;return new Response(null,{status:202,headers:{"Cache-Control":"no-store"}})}
 if(b.method==="initialize")return rpc(id,{protocolVersion:P.supportedProtocols.includes(b.params?.protocolVersion)?b.params.protocolVersion:P.protocol,capabilities:{tools:{}},serverInfo:{name:CORE.name,version:CORE.version}});
 if(b.method==="ping")return rpc(id,{});
 if(b.method==="tools/list"){const tools=b.params?.catalog==="ctl"?(available.length?CTL_TOOLS:[]):[...available,...(available.length?CTL_TOOLS:[])];console.info(P.events.http,{trace,operation:"tools/list",toolCount:tools.length,tools:tools.map(t=>t.name),executionAuthorized:allowed(claims,"ps_execute")});return rpc(id,{tools})}
 if(b.method==="tools/call"){const result=await dispatch(b.params?.name,b.params?.arguments??{});const data=result.data??result;const isError=!result.status||result.status>=400||data?.ok===false;const structuredContent=!isError&&typeof data?.content==="string"?{...data,contentBase64:data.content}:data;return rpc(id,{content:[{type:"text",text:JSON.stringify(structuredContent)}],structuredContent,isError})}
 return error(id,-32601,"Method not found");
 }finally{console.info(P.events.http,{trace,status,durationMs:Date.now()-start})}
}
