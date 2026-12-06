import {CORE} from "./linkcore.js?v=0113";
import {agentError,checkAbort} from "./agent-channel.js?v=0113";
import {toolsForChat} from "./chat-agent-tools.js?v=0113";
import {safeFilename} from "./agent-artifacts.js?v=0113";
import {REMOTE_AGENT,REPOSITORY_AGENT,validRemoteId} from "./remote-agent-protocol.js?v=0113";
const C=CORE.agentAPI.ai,P=REMOTE_AGENT.paths,str={type:"string"},num={type:"integer"};
const tool=(name,description,properties,required=[],readOnlyHint=true)=>({name,description,inputSchema:{type:"object",properties,required,additionalProperties:false},annotations:{readOnlyHint,destructiveHint:!readOnlyHint,openWorldHint:true}});
const d={deviceId:str};
const remote=[tool("workspace_roots","List currently open authorized Explorer roots on the selected Local Agent.",d,["deviceId"]),tool("remote_devices","Discover your authorized Local Agents.",{}),tool("remote_status","Check whether an authorized Local Agent is connected.",d,["deviceId"]),tool("ps_status","Check PowerShell execution authorization.",d,["deviceId"]),tool("ps_execute","Run PowerShell via the existing device grant. Raw commands require full authorization and user confirmation.",{...d,command:str},["deviceId","command"],false),tool("ps_task_status","Check a PowerShell task.",{...d,id:str},["deviceId","id"]),tool("ps_task_output","Read PowerShell task output, with an optional offset.",{...d,id:str,offset:num},["deviceId","id"]),tool("ps_cancel","Stop a PowerShell task started by this turn.",{...d,id:str},["deviceId","id"],false)];
const repo=Object.entries(REPOSITORY_AGENT.schemas).filter(([n])=>REPOSITORY_AGENT.permissions[n]==="read").map(([n,props])=>tool(n,"Use the existing CLI/MCP repository operation in the matched current chat: "+n,{...d,...Object.fromEntries(Object.entries(props).filter(([k])=>k!=="root"&&k!=="path"))},["deviceId",...REPOSITORY_AGENT.required[n]]));
const stage=[tool("artifact_start","Begin staged attachment generation. Use for long MD, PPTX (JSON array of title/body objects), DOCX, PDF, JPG or PNG. No file is written yet.",{name:str},["name"],false),tool("artifact_append","Append a text chunk (max 16000 characters) at the exact returned UTF-16 offset. For structured files concatenate valid JSON across chunks.",{session:str,offset:num,content:str},["session","offset","content"],false),tool("artifact_finish","Validate and create the staged attachment in the current chat exactly once.",{session:str},["session"],false),tool("artifact_abort","Discard an unfinished attachment.",{session:str},["session"],false)];
const workspaceRead=[tool("workspace_list_files","List only the currently open authorized workspace documents. Files are not sent until read is requested.",{}),tool("workspace_read_file","Read saved UTF-8 bytes from an open workspace document, using byte offset and returned next. Recheck version and permissions on every request.",{id:str,offset:num},["id"]),tool("workspace_read_buffer","Read the current editor buffer including unsaved edits, using character offset and returned next. A large file buffer may be partial.",{id:str,offset:num},["id"])];
export function runtimeToolsForChat(write=false,extended=true,workspaceAccess=false){
 const direct=[...remote,...repo].filter(t=>write||t.name!=="ps_cancel");
 const aliases=["cli_call","mcp_call"].map(n=>tool(n,"Invoke a built-in BV Note CLI/MCP remote operation using the same device and repository permissions. Not an arbitrary external MCP server.",{operation:{type:"string",enum:direct.map(t=>t.name)},arguments:{type:"object"}},["operation","arguments"],false));
 return [...toolsForChat(write,extended),...direct,...aliases,...(write?stage:[]),...(write&&workspaceAccess?workspaceRead:[])];
}
function validate(spec,args){if(!spec||!args||typeof args!=="object"||Array.isArray(args)||spec.inputSchema.required.some(k=>!Object.hasOwn(args,k))||Object.entries(args).some(([k,v])=>{const s=spec.inputSchema.properties[k];return !s||(s.type==="integer"?!Number.isSafeInteger(v):s.type==="object"?!v||typeof v!=="object"||Array.isArray(v):typeof v!==s.type)||s.enum&&!s.enum.includes(v)}))throw agentError("invalid_arguments")}
const enc=new TextEncoder();
export function createAgentRuntime({api,fileActions=false,extended=true,repoId,workspaceAccess=null,valid=()=>true,signal,remoteRequest,confirmCommand=async()=>false,id=()=>crypto.randomUUID()}){
 const stages=new Map(),tasks=new Set(),denied=new Set(),direct=[...remote,...repo],specs=runtimeToolsForChat(fileActions,extended,!!workspaceAccess),chat=toolsForChat(fileActions,extended);
 const guard=()=>{checkAbort(signal);if(!valid())throw agentError("cancelled")};
 const write=()=>{guard();if(!fileActions)throw agentError("file_permission_denied")};
 async function request(path,payload){guard();if(!remoteRequest)throw agentError("remote_unavailable");const value=await remoteRequest(path,payload);guard();if(!value||value.ok===false)throw agentError("remote_task_failed");return Object.hasOwn(value,"value")?value.value:value}
 async function task(deviceId,operation,args={},confirm=false){if(workspaceAccess&&operation.startsWith("ps_")){guard();if(!workspaceAccess.valid()||deviceId!==workspaceAccess.deviceId)throw agentError("scope_expired");const value=await workspaceAccess.ps(operation,args);guard();return value}return request(P.task,{deviceId,operation,arguments:args,confirm,...(operation==="ps_execute"&&repoId?{chatRepoId:repoId}:{})})}
 async function remoteCall(name,args){
  validate(specs.find(t=>t.name===name),args);
  if(name==="remote_devices"){if(workspaceAccess){if(!workspaceAccess.valid())throw agentError("scope_expired");return {devices:[{deviceId:workspaceAccess.deviceId,local:true}]}}const v=await request(P.device,{action:"list"});return {devices:(v.devices??[]).filter(x=>validRemoteId(x.device_id)&&!x.revoked_at&&(!x.expires_at||Date.parse(x.expires_at)>Date.now())).map(x=>({deviceId:x.device_id,expiresAt:x.expires_at}))}}
  const {deviceId,...params}=args;if(!validRemoteId(deviceId))throw agentError("invalid_device");
  if(name==="remote_status"){if(workspaceAccess?.valid()&&deviceId===workspaceAccess.deviceId)return {online:true,local:true};return request(P.status,{deviceId})}
  if(name==="workspace_roots"&&workspaceAccess){if(!workspaceAccess.valid()||deviceId!==workspaceAccess.deviceId)throw agentError("scope_expired");const value=await workspaceAccess.call(name,{});guard();if(!workspaceAccess.valid())throw agentError("scope_expired");return value}
  if(name==="ps_execute"){
   if(!params.command.trim()||enc.encode(params.command).length>REMOTE_AGENT.maxMessageBytes/2)throw agentError("invalid_arguments");
   const raw=!Object.hasOwn(CORE.agentAPI.powershellExecution.commands,params.command),status=await task(deviceId,"ps_status");
   if(!status.executionReady)throw agentError("authorization_required");
   if(raw){write();if(!status.fullCommandAuthorized)throw agentError("full_permission_required");const key=deviceId+"\n"+params.command;if(denied.has(key))throw agentError("user_denied");if(!await confirmCommand(params.command)){denied.add(key);throw agentError("user_denied")}guard()}
   const v=await task(deviceId,name,params,true);if(v?.id)tasks.add(deviceId+":"+v.id);return v;
  }
  if(["ps_cancel","ps_task_status","ps_task_output"].includes(name)){if(name==="ps_cancel")write();if((name==="ps_cancel"||workspaceAccess)&&!tasks.has(deviceId+":"+params.id))throw agentError("invalid_task")}
  if(name.startsWith("repo_")){
   const context=await task(deviceId,"repo_context"),matched=!!repoId&&typeof context?.root==="string"&&!!context.root&&typeof context.path==="string"&&context.path.split(/[\\/]/).filter(Boolean).at(-1)===String(repoId);
   if(name==="repo_context")return {matched};
   if(!matched)throw agentError("repository_mismatch");
   return task(deviceId,name,{...params,root:context.root,path:context.path});
  }
  return task(deviceId,name,params);
 }
 async function staged(name,args){
  write();validate(specs.find(t=>t.name===name),args);
  if(name==="artifact_start"){if(stages.size>=C.fileActionsMax)throw agentError("file_action_limit");const filename=safeFilename(args.name);if(/\.zip$/i.test(filename))throw agentError("unsupported_artifact");const session=id();stages.set(session,{name:filename,content:""});return {session,offset:0}}
  const s=stages.get(args.session);if(!s)throw agentError("invalid_upload_session");
  if(name==="artifact_abort"){stages.delete(args.session);return {aborted:true}}
  if(name==="artifact_append"){if(args.offset!==s.content.length)throw agentError("invalid_upload_offset");if(!args.content.length||args.content.length>C.promptChars||s.content.length+args.content.length>C.artifactChars||enc.encode(s.content+args.content).length>C.artifactBytes)throw agentError("artifact_size_limit");s.content+=args.content;return {session:args.session,offset:s.content.length}}
  stages.delete(args.session);return api.call("create_attachment",{name:s.name,content:s.content});
 }
 return {async call(name,args={}){guard();if(!specs.some(t=>t.name===name))throw agentError("invalid_operation");if(workspaceRead.some(t=>t.name===name)){write();validate(specs.find(t=>t.name===name),args);if(!workspaceAccess?.valid())throw agentError("scope_expired");const value=await workspaceAccess.call(name,args);guard();if(!workspaceAccess.valid())throw agentError("scope_expired");return value}if(chat.some(t=>t.name===name))return api.call(name,args);if(name.startsWith("artifact_"))return staged(name,args);if(name==="cli_call"||name==="mcp_call"){validate(specs.find(t=>t.name===name),args);return remoteCall(args.operation,args.arguments)}if(direct.some(t=>t.name===name))return remoteCall(name,args);throw agentError("invalid_operation")},clear(){stages.clear();tasks.clear();denied.clear()}};
}
