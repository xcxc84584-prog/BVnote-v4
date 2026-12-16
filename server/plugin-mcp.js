import {mcpRequest} from "./aci-service.js";
import {catalog} from "../aci.js";
import {createCTL,CTL_TOOLS} from "../agent-toolbox.js";
import {checkAgentGrant} from "./agent-grants.js";
import {CORE} from "../linkcore.js";
import {bounded,handleAgentStorage} from "./agent-storage.js";
import {handleTransfer} from "./agent-transfer.js";
import {REMOTE_PATHS,routeRemote} from "./remote-agent-channel.js";
import {REMOTE_DEVICE_PATH,remoteDeviceControl} from "./remote-device-control.js";
import {schemas,required,pathTool,repository,remote,allowed,permittedTools} from "./plugin-tool-schema.js";
export {permittedTools} from "./plugin-tool-schema.js";
const P=CORE.agentAPI.pluginMCP,A=CORE.agentAPI;
export async function pluginMcp(req,env,sql,claims){
 const trace=crypto.randomUUID(),start=performance.now();let status=500,bytesIn=0,bytesOut=0,operation="invalid";
 const reply=(data,s=200)=>{status=s;const body=JSON.stringify(data);bytesOut=new TextEncoder().encode(body).byteLength;return new Response(body,{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store","Server-Timing":"mcp;dur="+(performance.now()-start).toFixed(1)}})};
 const rpc=(id,result)=>reply({jsonrpc:"2.0",id,result});
 const error=(id,code,message)=>reply({jsonrpc:"2.0",id,error:{code,message}});
 try{
 if(!claims)return reply({error:"unauthorized"},401);
 if(req.method!=="POST"){status=405;return new Response(null,{status:405,headers:{"Allow":"POST","Cache-Control":"no-store"}})}
 let b;try{const raw=await bounded(req.body,Math.ceil(A.chunkBytes/3)*4+A.maxBodyBytes);bytesIn=raw.byteLength;b=JSON.parse(new TextDecoder().decode(raw))}catch(e){return reply({error:e.status===413?"too_large":"invalid_json"},e.status===413?413:400)}
 if(!b||typeof b!=="object"||Array.isArray(b))return reply({error:"invalid_request"},400);
 const api=new URL(req.url).pathname===P.apiPath;
 const invoke=async(name,args)=>{
 if(!Object.hasOwn(schemas,name)||!args||typeof args!=="object"||Array.isArray(args))return {error:"invalid_operation"};
 if(!allowed(claims,name))return {status:403,data:{error:"forbidden"}};
 if(Object.keys(args).some(k=>!Object.hasOwn(schemas[name],k)||(schemas[name][k].type==="integer"?!Number.isSafeInteger(args[k]):typeof args[k]!==schemas[name][k].type))||(required[name]??[]).some(k=>!Object.hasOwn(args,k))||(["trash","repo_delete","fs_delete"].includes(name)&&args.confirm!==true))return {error:"invalid_arguments"};
 if(Object.hasOwn(catalog,name))return mcpRequest(env,sql,claims,name,args);
 if(remote(name)){
  if(name==="ps_execute"&&(args.confirm!==true||!args.command.trim()))return {status:400,data:{error:"invalid_command_or_confirmation"}};
  const {deviceId,confirm,requestId,...parameters}=args;if(name==="repo_delete"||name==="fs_delete")parameters.confirm=confirm;
  const path=name==="remote_devices"?REMOTE_DEVICE_PATH:name==="remote_status"?REMOTE_PATHS.status:REMOTE_PATHS.task;
  const payload=name==="remote_devices"?{action:"list"}:name==="remote_status"?{deviceId}:{deviceId,operation:name,arguments:parameters,confirm,...(requestId?{requestId}:{})};
  const request=new Request(new URL(path,req.url),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const response=name==="remote_devices"?await remoteDeviceControl(request,sql,claims):await routeRemote(request,env,sql,claims);
  return {status:response.status,data:await response.json()};
 }
 const request=new Request(new URL(A.basePath+"/"+name,req.url),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(args)});
 const r=A.transferOperations.includes(name)?await handleTransfer(request,env,sql,claims,name):await handleAgentStorage(request,env,sql,claims);const data=await r.json();if(name==="status"&&r.ok){const tools=[...permittedTools(claims),...CTL_TOOLS].map(t=>t.name);return {status:r.status,data:{...data,version:CORE.version,mcp:{tools,toolCount:tools.length,executionAuthorized:allowed(claims,"ps_execute"),remoteConfigured:!!env.REMOTE_AGENT}}}}return {status:r.status,data};
 };
 const available=permittedTools(claims);const ctl=createCTL({tools:available,signal:req.signal,call:async(name,args)=>{if(claims.jti&&Number.isFinite(claims.exp)&&claims.exp<=Date.now()/1000)throw Object.assign(Error("grant_expired"),{code:"grant_expired"});if(claims.jti&&!await checkAgentGrant(sql,claims))throw Object.assign(Error("forbidden"),{code:"forbidden"});const r=await invoke(name,args);if(!r.status||r.status>=400||r.data?.ok===false)throw Object.assign(Error("operation_failed"),{code:r.data?.error||r.error||"operation_failed"});return r.data},record:details=>console.info("ctl_task",{trace,...details})});
 const dispatch=async(name,args)=>{operation=Object.hasOwn(schemas,name)||CTL_TOOLS.some(t=>t.name===name)?name:"unknown";if(CTL_TOOLS.some(t=>t.name===name)){try{if(!available.length)return {status:403,data:{error:"forbidden"}};const data=await ctl.call(name,args);return {status:200,data}}catch(e){return {status:400,data:{error:e.code||"ctl_failed"}}}}return invoke(name,args)};
 if(api){const result=await dispatch(b.name,b.arguments??{});return reply(result.data??result,result.status??400)}
 const id=b.id??null;
 if(b.jsonrpc!=="2.0"||typeof b.method!=="string")return error(id,-32600,"Invalid Request");
 if(!Object.hasOwn(b,"id")){status=202;return new Response(null,{status:202,headers:{"Cache-Control":"no-store"}})}
 if(b.method==="initialize")return rpc(id,{protocolVersion:P.supportedProtocols.includes(b.params?.protocolVersion)?b.params.protocolVersion:P.protocol,capabilities:{tools:{}},serverInfo:{name:CORE.name,version:CORE.version}});
 if(b.method==="ping")return rpc(id,{});
 if(b.method==="tools/list"){operation="tools/list";const tools=b.params?.catalog==="ctl"?(available.length?CTL_TOOLS:[]):[...available,...(available.length?CTL_TOOLS:[])];console.info(P.events.http,{trace,operation:"tools/list",toolCount:tools.length,tools:tools.map(t=>t.name),executionAuthorized:allowed(claims,"ps_execute")});return rpc(id,{tools})}
 if(b.method==="tools/call"){const result=await dispatch(b.params?.name,b.params?.arguments??{});const data=result.data??result;const isError=!result.status||result.status>=400||data?.ok===false;const structuredContent=!isError&&typeof data?.content==="string"?{...data,contentBase64:data.content}:data;return rpc(id,{content:[{type:"text",text:JSON.stringify(structuredContent)}],structuredContent,isError})}
 return error(id,-32601,"Method not found");
 }finally{const durationMs=performance.now()-start;console.info(P.events.http,{trace,operation,status,durationMs:Math.round(durationMs),bytesIn,bytesOut,KBps:durationMs>0?Math.round((bytesIn+bytesOut)/1024*1000/durationMs):null})}
}
