import {CORE} from "./linkcore.js?v=0114";
import {agentError,checkAbort} from "./agent-channel.js?v=0114";
import {toolsForChat} from "./chat-agent-tools.js?v=0114";
import {safeFilename} from "./agent-artifacts.js?v=0114";
import {REMOTE_AGENT,REPOSITORY_AGENT,validRemoteId} from "./remote-agent-protocol.js?v=0114";
const C=CORE.agentAPI.ai,P=REMOTE_AGENT.paths,str={type:"string"},num={type:"integer"};
const tool=(name,description,properties,required=[],readOnlyHint=true)=>({name,description,inputSchema:{type:"object",properties,required,additionalProperties:false},annotations:{readOnlyHint,destructiveHint:!readOnlyHint,openWorldHint:true}});
const d={deviceId:str};
const remote=[tool("workspace_roots","List currently open authorized Explorer roots on the selected Local Agent.",d,["deviceId"]),tool("remote_devices","Discover your authorized Local Agents.",{}),tool("remote_status","Check whether an authorized Local Agent is connected.",d,["deviceId"]),tool("ps_status","Check PowerShell execution authorization.",d,["deviceId"]),tool("ps_execute","Run PowerShell via the existing device grant. Raw commands require full authorization and user confirmation.",{...d,command:str},["deviceId","command"],false),tool("ps_task_status","Check a PowerShell task.",{...d,id:str},["deviceId","id"]),tool("ps_task_output","Read PowerShell task output, with an optional offset.",{...d,id:str,offset:num},["deviceId","id"]),tool("ps_cancel","Stop a PowerShell task started by this turn.",{...d,id:str},["deviceId","id"],false)];
const psCode=[tool("ps_read_code","Read bounded UTF-8 source lines via authorized PowerShell. Returns task ID; poll ps_task_output for JSON and SHA256.",{...d,path:str,startLine:num,lineCount:num},["deviceId","path","startLine","lineCount"]),tool("ps_replace_code","Replace exactly one occurrence in existing UTF-8 source; require SHA256 from ps_read_code and confirmation. Poll task and verify result.",{...d,path:str,sha256:str,oldText:str,newText:str},["deviceId","path","sha256","oldText","newText"],false)];
const repo=Object.entries(REPOSITORY_AGENT.schemas).filter(([n])=>REPOSITORY_AGENT.permissions[n]==="read").map(([n,props])=>tool(n,"Use the existing CLI/MCP repository operation in the matched current chat: "+n,{...d,...Object.fromEntries(Object.entries(props).filter(([k])=>k!=="root"&&k!=="path"))},["deviceId",...REPOSITORY_AGENT.required[n]]));
const stage=[tool("artifact_start","Begin staged attachment generation. Use for long MD, PPTX (JSON array of title/body objects), DOCX, PDF, JPG or PNG. No file is written yet.",{name:str},["name"],false),tool("artifact_append","Append a text chunk (max 16000 characters) at the exact returned UTF-16 offset. For structured files concatenate valid JSON across chunks.",{session:str,offset:num,content:str},["session","offset","content"],false),tool("artifact_finish","Validate and create the staged attachment in the current chat exactly once.",{session:str},["session"],false),tool("artifact_abort","Discard an unfinished attachment.",{session:str},["session"],false)];
const workspaceRead=[tool("workspace_list_files","List only the currently open authorized workspace documents. Files are not sent until read is requested.",{}),tool("workspace_read_file","Read saved UTF-8 bytes from an open workspace document, using byte offset and returned next. Recheck version and permissions on every request.",{id:str,offset:num},["id"]),tool("workspace_read_buffer","Read the current editor buffer including unsaved edits, using character offset and returned next. A large file buffer may be partial.",{id:str,offset:num},["id"])];
export function runtimeToolsForChat(write=false,extended=true,workspaceAccess=false){
 const direct=[...remote,...repo,...(write?psCode:[])].filter(t=>write||t.name!=="ps_cancel");
 const aliases=["cli_call","mcp_call"].map(n=>tool(n,"Invoke a built-in BV Note CLI/MCP remote operation using the same device and repository permissions. Not an arbitrary external MCP server.",{operation:{type:"string",enum:direct.map(t=>t.name)},arguments:{type:"object"}},["operation","arguments"],false));
 return [...toolsForChat(write,extended),...direct,...aliases,...(write?stage:[]),...(write&&workspaceAccess?workspaceRead:[])];
}
function validate(spec,args){if(!spec||!args||typeof args!=="object"||Array.isArray(args)||spec.inputSchema.required.some(k=>!Object.hasOwn(args,k))||Object.entries(args).some(([k,v])=>{const s=spec.inputSchema.properties[k];return !s||(s.type==="integer"?!Number.isSafeInteger(v):s.type==="object"?!v||typeof v!=="object"||Array.isArray(v):typeof v!==s.type)||s.enum&&!s.enum.includes(v)}))throw agentError("invalid_arguments")}
const enc=new TextEncoder();
const psLiteral=value=>"'"+value.replaceAll("'","''")+"'";
export function psCodeCommand(name,args){
 const path=args.path;
 if(typeof path!=="string"||!(/^[A-Za-z]:\\[^<>:"|?*\x00-\x1f]+$/.test(path))||path.length>512||path.split("\\").some(x=>x===".."||x==="."))throw agentError("invalid_path");
 const header="$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); $p="+psLiteral(path)+"; $enc=[Text.UTF8Encoding]::new($false,$true); if(-not [IO.File]::Exists($p)){throw 'file_not_found'}; $bytes=[IO.File]::ReadAllBytes($p); $sha=[Security.Cryptography.SHA256]::Create(); try{$hash=([BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}; $bom=$bytes.Length -ge 3 -and $bytes[0] -eq 239 -and $bytes[1] -eq 187 -and $bytes[2] -eq 191; $offset=0; if($bom){$offset=3}; $text=$enc.GetString($bytes,$offset,$bytes.Length-$offset); if($text.Contains([char]0)){throw 'binary_file'}; ";
 if(name==="ps_read_code"){
  const {startLine,lineCount}=args;if(!Number.isSafeInteger(startLine)||startLine<1||!Number.isSafeInteger(lineCount)||lineCount<1||lineCount>120)throw agentError("invalid_range");
  return header+"$lines=[regex]::Split($text,'\\r\\n|\\n|\\r'); $start="+startLine+"; $count="+lineCount+"; if($start -gt $lines.Length){throw 'invalid_range'}; $out=@(); $chars=0; for($i=$start-1;$i -lt [Math]::Min($lines.Length,$start-1+$count);$i++){if($chars+$lines[$i].Length -gt 5000){if($out.Count -eq 0){throw 'line_too_large_use_raw_ps'};break}; $out+=([pscustomobject]@{line=$i+1;text=$lines[$i]});$chars+=$lines[$i].Length}; $next=$start+$out.Count; if($next -gt $lines.Length){$next=$null}; [pscustomobject]@{sha256=$hash;totalLines=$lines.Length;nextLine=$next;lines=$out}|ConvertTo-Json -Depth 5 -Compress";
 }
 if(name!=="ps_replace_code"||!/^[a-fA-F0-9]{64}$/.test(args.sha256)||typeof args.oldText!=="string"||!args.oldText||typeof args.newText!=="string"||enc.encode(args.oldText+args.newText).length>4500)throw agentError("invalid_arguments");
 const b64=value=>btoa(Array.from(enc.encode(value),v=>String.fromCharCode(v)).join(""));
 return header+"if($hash -ne "+psLiteral(args.sha256.toLowerCase())+"){throw 'file_conflict'}; $old=$enc.GetString([Convert]::FromBase64String("+psLiteral(b64(args.oldText))+")); $new=$enc.GetString([Convert]::FromBase64String("+psLiteral(b64(args.newText))+")); $i=$text.IndexOf($old,[StringComparison]::Ordinal); if($i -lt 0 -or $text.IndexOf($old,$i+1,[StringComparison]::Ordinal) -ge 0){throw 'match_not_unique'}; $updated=$text.Substring(0,$i)+$new+$text.Substring($i+$old.Length); $tmp=[IO.Path]::Combine([IO.Path]::GetDirectoryName($p),'.cluster-edit-'+[guid]::NewGuid().ToString()+'.tmp'); try{[IO.File]::WriteAllText($tmp,$updated,[Text.UTF8Encoding]::new($bom,$true)); $current=(Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant(); if($current -ne $hash){throw 'file_conflict'}; [IO.File]::Replace($tmp,$p,$null); [pscustomobject]@{ok=$true;sha256=(Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant()}|ConvertTo-Json -Compress}finally{if([IO.File]::Exists($tmp)){[IO.File]::Delete($tmp)}}";
}
export function createAgentRuntime({api,fileActions=false,extended=true,repoId,workspaceAccess=null,valid=()=>true,signal,remoteRequest,confirmCommand=async()=>false,id=()=>crypto.randomUUID()}){
 const stages=new Map(),tasks=new Set(),denied=new Set(),direct=[...remote,...repo,...(fileActions?psCode:[])],specs=runtimeToolsForChat(fileActions,extended,!!workspaceAccess),chat=toolsForChat(fileActions,extended);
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
  if(psCode.some(t=>t.name===name)){write();const command=psCodeCommand(name,params);return remoteCall("ps_execute",{deviceId,command})}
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
  if(name==="ps_task_output"){const value=await task(deviceId,name,params);if(typeof value?.contentBase64==="string"){const bytes=Uint8Array.from(atob(value.contentBase64),x=>x.charCodeAt(0));let text,used=bytes.length;try{text=new TextDecoder("utf-8",{fatal:true}).decode(bytes)}catch{if(value.hasMore){for(let trim=1;trim<=3&&trim<bytes.length;trim++){try{text=new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,bytes.length-trim));used=bytes.length-trim;break}catch{}}}if(text===undefined)text=new TextDecoder("big5").decode(bytes)}const {contentBase64,...meta}=value;return {...meta,text,nextOffset:value.offset+used,hasMore:value.offset+used<value.bytes}}return value}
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
