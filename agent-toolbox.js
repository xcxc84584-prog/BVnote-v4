import {CORE} from "./linkcore.js?v=0138";
import {TRANSFER_PROFILE as P} from "./remote-agent-protocol.js?v=0138";
// CTL: bounded parser, registry-derived manual and dependency executor. No eval.
const fail=code=>Object.assign(new Error(code),{code});
const own=(o,k)=>Object.hasOwn(o,k);
const forbidden=new Set(["__proto__","prototype","constructor"]);
const maxNodes=128,maxDepth=24,maxSource=262144,maxParallel=P.parallel,maxDevices=32;
// FIFO readers/writer gate: concurrent reads, exclusive mutations; no starvation.
export function createReadWriteQueue(capacity=4){let active=0,writing=false;const pending=[];function pump(){if(writing)return;while(pending.length){const item=pending[0];if(active&&(item.read===false||active>=capacity))return;pending.shift();active++;if(!item.read)writing=true;Promise.resolve().then(item.fn).then(item.resolve,item.reject).finally(()=>{active--;if(!item.read)writing=false;pump()});if(writing)return}}return {run(read,fn){return new Promise((resolve,reject)=>{pending.push({read:read===true,fn,resolve,reject});pump()})}}}
export function parseCTL(source){
 if(typeof source!=="string"||!source.trim()||source.length>maxSource)throw fail("ctl_invalid_source");
 let i=0,nodes=0,depth=0;
 const ws=()=>{while(i<source.length){if(/\s/.test(source[i])){i++;continue}if(source.startsWith("//",i)){const end=source.indexOf("\n",i);i=end<0?source.length:end+1;continue}break}};
 const take=s=>{ws();if(source.startsWith(s,i)){i+=s.length;return true}return false};
 const need=s=>{if(!take(s))throw fail("ctl_syntax")};
 const ident=()=>{ws();const m=/^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(i));if(!m||forbidden.has(m[0]))throw fail("ctl_identifier");i+=m[0].length;return m[0]};
 function nested(fn){if(++depth>maxDepth)throw fail("ctl_depth");try{return fn()}finally{depth--}}
 function value(){return nested(()=>{ws();if(take("$")){const name=ident(),path=[];while(take("."))path.push(ident());return {kind:"ref",name,path}}
 if(source[i]==='"'){const start=i++;let closed=false;while(i<source.length){const c=source[i++];if(c==="\\"){i++;continue}if(c==='"'){closed=true;break}}if(!closed)throw fail("ctl_string");try{return {kind:"literal",value:JSON.parse(source.slice(start,i))}}catch{throw fail("ctl_string")}}
 if(take("[")){const items=[];if(!take("]")){do{items.push(value())}while(take(","));need("]")}return {kind:"array",items}}
 if(take("{")){const entries=fields("}",true);return {kind:"object",entries}}
 const m=/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)(?![A-Za-z0-9_.])/.exec(source.slice(i));if(!m)throw fail("ctl_value");i+=m[0].length;const v=JSON.parse(m[0]);if(typeof v==="number"&&!Number.isFinite(v))throw fail("ctl_value");return {kind:"literal",value:v}})}
 function fields(end,quoted=false){const out=[],seen=new Set();if(take(end))return out;do{let k;if(quoted){const v=value();if(v.kind!=="literal"||typeof v.value!=="string")throw fail("ctl_key");k=v.value}else k=ident();if(forbidden.has(k)||seen.has(k))throw fail("ctl_duplicate_key");seen.add(k);need(":");out.push([k,value()])}while(take(","));need(end);return out}
 function atom(){return nested(()=>{if(take("(")){const x=sequence();need(")");return x}let name=ident(),label=null;if(take("=")){label=name;name=ident()}need("<");const type=ident();need(">");need("(");const entries=fields(")");if(++nodes>maxNodes)throw fail("ctl_task_limit");return {kind:"call",action:name,type,label,entries}})}
 const chain=(next,op,kind)=>{let a=next();while(take(op))a={kind,left:a,right:next()};return a};
 const parallel=()=>chain(atom,"||","parallel"),success=()=>chain(parallel,"&&","success"),sequence=()=>chain(success,";","sequence");
 const ast=sequence();ws();if(i!==source.length)throw fail("ctl_syntax");return ast;
}
const spec=(key,names,note,readOnly=false)=>({key,names,note,readOnly});
export const CTL_REGISTRY=Object.freeze([
 spec("status<toolbox>",["status","local_status"],"Toolbox capability status",true),
 spec("status<device>",["remote_status"],"deviceId required",true),
 spec("list<device>",["remote_devices"],"List authorized devices",true),
 spec("status<ps>",["ps_status"],"Execution status",true),
 spec("list<workspace>",["workspace_roots","workspace_list_files"],"Authorized workspace roots",true),
 spec("list<buffer>",["workspace_list_files"],"Open editor documents",true),
 spec("env<list>",["env_list","workspace_roots"],"List current authorized environments; no grants",true),
 spec("env<add>",["env_add","env_list","workspace_roots"],"Register an already authorized path; optional alias"),
 spec("env<use>",["env_list","workspace_roots"],"Select an already authorized environment"),
 spec("env<remove>",["env_remove"],"Remove alias, never revoke permission"),
 spec("env<refresh>",["env_list","workspace_roots"],"Refresh authorized environments",true),
 spec("env<status>",["env_list","workspace_roots"],"Authorized environments",true),
 spec("list<folder>",["fs_list","list"],"Absolute path or cloud parentId",true),
 spec("list<repository>",["repo_list","list_repositories"],"List child repositories",true),
 spec("list<message>",["repo_entries","list_entries"],"List chat entries",true),
 spec("read<folder>",["fs_list","list"],"List folder",true),
 spec("metadata<file>",["fs_stat","metadata"],"File metadata",true),
 spec("read<file>",["fs_read","read"],"Bounded read; select encoding explicitly when copying",true),
 spec("read<code>",["ps_read_code"],"Versioned source lines",true),
 spec("update<code>",["ps_replace_code"],"Replace unique code fragment with SHA256 and approval"),
 spec("read<message>",["repo_read","read_entry"],"Read message",true),
 spec("read<attachment>",["repo_read_attachment","read_attachment"],"Read attachment range",true),
 spec("read<rag>",["fs_rag_read","repo_rag_read","rag_read"],"Byte offset text retrieval",true),
 spec("read<pdf>",["read_pdf"],"Read PDF page by attachment id",true),
 spec("read<image>",["read_visual","fs_read_visual"],"Read image by attachment id",true),
 ...["docx","xlsx","pptx","document"].map(x=>spec("read<"+x+">",["read_document"],"Office attachment part by id",true)),
 spec("read<zip>",["read_zip"],"Archive attachment member",true),
 spec("read<buffer>",["workspace_read_buffer"],"Read authorized editor buffer",true),
 spec("read<workspace>",["workspace_read_file"],"Read authorized open file",true),
 spec("search<message>",["search_entries"],"Search chat entries",true),
 spec("search<rag>",["fs_rag_search","repo_rag_search","rag_search"],"Search a text attachment",true),
 spec("analyze<json>",["fs_rag_json_summary","repo_rag_json_summary","rag_json_summary"],"Bounded exact JSON statistics",true),
 spec("create<file>",["fs_create","create"],"Create only; no overwrite"),
 spec("create<folder>",["fs_mkdir","mkdir"],"Create directory"),
 spec("create<message>",["repo_comment"],"Append chat message"),
 spec("create<attachment>",["repo_upload","create_attachment"],"Create attachment"),
 spec("update<file>",["fs_write","write"],"Version checked replacement where required"),
 spec("update<attachment>",["replace_attachment"],"Replace attachment with confirmation"),
 spec("rename<attachment>",["rename_attachment"],"Rename attachment with confirmation"),
 spec("delete<file>",["fs_delete","trash"],"Delete with existing confirmation and policy"),
 spec("delete<folder>",["fs_delete","trash"],"Delete with existing confirmation and policy"),
 spec("delete<message>",["repo_delete"],"Delete versioned chat entry"),
 spec("delete<attachment>",["repo_delete","delete_attachment"],"Delete attachment"),
 spec("execute<ps>",["ps_execute"],"Submit command; existing grants and confirmation apply"),
 spec("task<status>",["ps_task_status"],"Query task by ID",true),
 spec("task<output>",["ps_task_output"],"Read output by offset",true),
 spec("task<wait>",["ps_task_status"],"Bounded wait for completion",true),
 spec("task<list>",["ps_history"],"List owned tasks",true),
 spec("task<cancel>",["ps_cancel"],"Cancel task"),
 spec("task<cancel_batch>",["ps_cancel"],"Cancel an array of owned task IDs"),
 spec("session<list>",["ps_session_list"],"List owned persistent PowerShell sessions",true),
 spec("session<close>",["ps_session_close"],"Close a named session; running tasks may be interrupted"),
 spec("context<repository>",["repo_context"],"Current repository context",true),
 ...[["start","upload_start"],["write","upload_chunk"],["status","upload_status"],["finish","upload_finish"],["cancel","upload_abort"]].map(([x,y])=>spec("transfer<"+x+">",["fs_"+y,"repo_"+y,y], "Staged upload; provider selects backend",x==="status")),
 spec("transfer<read>",["download_chunk","repo_read_attachment","fs_read"],"Read bounded transfer",true),
 ...[["start","artifact_start"],["append","artifact_append"],["finish","artifact_finish"],["abort","artifact_abort"]].map(([x,y])=>spec("artifact<"+x+">",[y],"Staged document generation"))
].map(x=>Object.freeze({...x,names:Object.freeze(x.names)})));
const registry=new Map(CTL_REGISTRY.map(x=>[x.key,x]));
export const CTL_TOOLS=Object.freeze([
 {name:"manual",description:"Read this mandatory CTL JSON manual before invoke; schemas are filtered to your capabilities.",inputSchema:{type:"object",properties:{key:{type:"string"}},additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:"invoke",description:"Invoke CTL: action<type>(key:value). Read manual first. ; sequence, && success, || parallel. Never bypass authorization.",inputSchema:{type:"object",properties:{command:{type:"string"}},required:["command"],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:true}},
 {name:"invoke_batch",description:"Execute bounded CTL expression containing grouped tasks.",inputSchema:{type:"object",properties:{command:{type:"string"}},required:["command"],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:true}}
]);
const readOnlyKey=node=>node.kind==="call"&&registry.get(node.action+"<"+node.type+">")?.readOnly===true;
function hasRef(v){return v.kind==="ref"||v.kind==="array"&&v.items.some(hasRef)||v.kind==="object"&&v.entries.some(([,x])=>hasRef(x))}
export function createCTL({tools,call,signal,valid=()=>true,record=()=>{},defaultDevice=null}){
 const specs=new Map(tools.map(t=>[t.name,t]));
 const guard=()=>{if(signal?.aborted||!valid())throw fail("cancelled")};
 const available=s=>s.names.some(n=>specs.has(n));
 const manual=(key=null)=>({protocol:"CTL",manualVersion:CORE.version,syntax:"action<type>(key:value)",operators:{";":"sequence","&&":"on_success","||":"parallel_when_safe"},precedence:["||","&&",";"],references:{"@":"authorized environment alias (device-scoped when env_add is available; otherwise invocation-local)","$":"named result field"},comment:"//",notes:["Use JSON values; Windows path F:/ or escaped backslashes.","Use ; between sequential expressions. A = read<file>(...) && create<file>(content:$A.content,...). This copies only the returned chunk; use base64 for exact bytes and verify next is null, or use staged transfers for larger files.","Manual lists available routes, not authority. Existing permission, confirmation and version checks apply.","Unknown-side-effect writes and PS are submitted serially unless PS explicitly declares parallel:true (caller asserts independence; not an OS sandbox). PS returns task ID; && waits for successful completion within the bounded wait; use task<wait> for polling.","Use provider:local/cloud/repository/chat and deviceId if ambiguous. env<add> is not a grant. Call manual with key for backend parameter schemas. search<rag> with path @all scans authorized environments with bounded coverage; use deviceOffset to continue devices. For staged local transfer, explicitly set provider:local on every call. task<wait> accepts timeoutMs (250–25000; default 10000); a timed-out dependency does not resume automatically."],tools:CTL_REGISTRY.filter(s=>available(s)&&(!key||s.key===key)).map(s=>({syntax:s.key,description:s.note,readOnly:s.readOnly,routes:s.names.filter(n=>specs.has(n)).map(n=>key?{name:n,parameters:specs.get(n).inputSchema}:{name:n,required:specs.get(n).inputSchema.required??[]})}))});
 async function invoke(command){
  const ast=parseCTL(command),aliases=new Map(),results=new Map(),labels=new Set(),gate=createReadWriteQueue(maxParallel);let current=null;
  const check=node=>{if(node.kind==="call"){const s=registry.get(node.action+"<"+node.type+">");if(!s||!available(s))throw fail("ctl_unsupported");if(node.label){if(labels.has(node.label))throw fail("ctl_duplicate_label");labels.add(node.label)}}else{check(node.left);check(node.right)}};check(ast);
  const evalValue=v=>{if(v.kind==="literal")return v.value;if(v.kind==="array")return v.items.map(evalValue);if(v.kind==="object")return Object.fromEntries(v.entries.map(([k,x])=>[k,evalValue(x)]));if(!results.has(v.name))throw fail("ctl_missing_result");let x=results.get(v.name);for(const k of v.path){if(!x||typeof x!=="object"||!own(x,k))throw fail("ctl_missing_result");x=x[k]}return x};
  const unwrap=v=>v?.ok===true&&own(v,"value")?v.value:v;
  const lower=p=>p.replaceAll("\\","/").replace(/\/+$/,"").toLowerCase();
  const inside=(path,base)=>lower(path)===lower(base)||lower(path).startsWith(lower(base)+"/");
  async function devices(){if(defaultDevice)return [defaultDevice];if(!specs.has("remote_devices"))return [];guard();const v=unwrap(await call("remote_devices",{}));return [...new Set((v?.devices??[]).filter(x=>!x.revoked_at&&!x.revokedAt&&(!x.expires_at||Date.parse(x.expires_at)>Date.now())&&(!x.expiresAt||Date.parse(x.expiresAt)>Date.now())).map(x=>x.deviceId??x.device_id??x.id).filter(x=>typeof x==="string"&&x))].sort()}
  async function environmentPage(args={}){
   const name=specs.has("env_list")?"env_list":"workspace_roots",schema=specs.get(name)?.inputSchema;if(!schema)throw fail("ctl_unsupported");
   const ids=schema.properties?.deviceId?(args.deviceId?[args.deviceId]:await devices()):[null],offset=args.offset??0;
   if(!Number.isSafeInteger(offset)||offset<0||offset>ids.length)throw fail("ctl_arguments");
   const slice=ids.slice(offset,offset+maxDevices),entries=[],unavailable=[];
   for(let i=0;i<slice.length;i+=maxParallel){guard();const page=await Promise.all(slice.slice(i,i+maxParallel).map(async id=>{try{const v=unwrap(await call(name,id?{deviceId:id}:{}));if(v?.ok===false||v?.error)throw fail(v.error||"operation_failed");const rows=Array.isArray(v)?v:v?.environments??v?.roots??[];return {id,rows}}catch(e){return {id,error:e.code||"device_unavailable"}}}));for(const x of page){if(x.error){unavailable.push({deviceId:x.id,error:x.error});continue}for(const r of x.rows){const v=typeof r==="string"?{path:r}:r;if(typeof (v.path??v.root)!=="string")continue;entries.push({...v,path:(v.path??v.root).replaceAll("\\","/"),...(x.id?{deviceId:x.id}:{})})}}}
   return {environments:entries,unavailable,next:offset+slice.length<ids.length?offset+slice.length:null,complete:offset===0&&slice.length===ids.length&&!unavailable.length};
  }
  async function environments(args){const p=await environmentPage(args);if(p.next!==null)throw fail("device_required");return p.environments}
  async function device(args){if(args.deviceId)return args.deviceId;if(defaultDevice)return defaultDevice;const ids=await devices();if(ids.length===1)return ids[0];if(typeof args.path==="string"&&/^[A-Za-z]:[\\/]/.test(args.path)){const rows=await environments({}),matches=[...new Set(rows.filter(e=>inside(args.path,e.path)).map(e=>e.deviceId).filter(Boolean))];if(matches.length===1)return matches[0]}throw fail("device_required")}
  async function env(type,args){
   if(["list","status","refresh"].includes(type))return environmentPage(args);
   if(type==="remove"){const alias=args.alias??args.path;if(typeof alias!=="string"||!alias)throw fail("ctl_arguments");if(specs.has("env_remove")){const props=specs.get("env_remove").inputSchema.properties;const row=aliases.get(alias);const v=unwrap(await call("env_remove",{alias,...(props.deviceId?{deviceId:args.deviceId??row?.deviceId??await device(args)}:{})}));if(v?.ok===false||v?.error)throw fail(v.error||"operation_failed");aliases.delete(alias);if(current===alias)current=null;return v}throw fail("ctl_unsupported")}
   const entries=await environments(args);let row=args.alias?aliases.get(args.alias):null;if(row&&args.deviceId&&row.deviceId&&args.deviceId!==row.deviceId)row=null;
   const path=args.path??row?.path??(args.alias&&entries.find(e=>e.aliases?.includes(args.alias))?.path);
   if(typeof path!=="string"||!/^[A-Za-z]:[\\/]/.test(path))throw fail("environment_not_authorized");
   const matching=entries.filter(e=>inside(path,e.path)),ids=[...new Set(matching.map(e=>e.deviceId??null))];
   if(!matching.length)throw fail("environment_not_authorized");if(ids.length>1&&!args.deviceId&&!row?.deviceId)throw fail("device_required");
   const selected=args.deviceId??row?.deviceId??ids[0];
   if(args.alias!==undefined&&(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(args.alias)||["all","chat","workspace"].includes(args.alias)))throw fail("ctl_identifier");
   const alias=args.alias??path,entry={path,deviceId:selected};
   if(type==="add"&&specs.has("env_add")){const props=specs.get("env_add").inputSchema.properties;const v=unwrap(await call("env_add",{path:path.replaceAll("/","\\"),...(args.alias?{alias:args.alias}:{}),...(props.deviceId?{deviceId:selected??await device(args)}:{})}));if(v?.ok===false||v?.error)throw fail(v.error||"operation_failed")}
   else if(specs.has("fs_stat")&&!matching.some(e=>lower(path)===lower(e.path))){const props=specs.get("fs_stat").inputSchema.properties;await call("fs_stat",{path:path.replaceAll("/","\\"),...(props.deviceId?{deviceId:selected??await device(args)}:{})})}
   aliases.set(alias,entry);if(type==="use")current=alias;return {path,alias,deviceId:selected,registered:true}
  }
  async function resolvePath(path,args){if(typeof path!=="string"||!path.startsWith("@"))return path;const m=/^@([A-Za-z_][A-Za-z0-9_]*)(?:\/(.*))?$/.exec(path);if(!m||m[1]==="all")throw fail("environment_reference");let root=aliases.get(m[1]);if(!root){const entries=await environments(args);const matches=entries.filter(x=>x.alias===m[1]||x.aliases?.includes(m[1])||/^[A-Za-z]:\/?$/.test(x.path)&&x.path[0].toLowerCase()===m[1].toLowerCase());if(matches.length!==1)throw fail("environment_reference");root=matches[0]}if(args.deviceId&&root.deviceId&&args.deviceId!==root.deviceId)throw fail("environment_device_mismatch");if(root.deviceId)args.deviceId=root.deviceId;const suffix=m[2];if(suffix&&suffix.split(/[\\/]/).some(x=>x===".."||x==="."||!x))throw fail("environment_reference");return root.path.replace(/\/+$/,"")+(suffix?"/"+suffix:"/")}
  async function route(node,args){
   const key=node.action+"<"+node.type+">",s=registry.get(key);if(node.action==="env"){if(Object.keys(args).some(k=>!["path","alias","deviceId","offset"].includes(k)))throw fail("ctl_arguments");return env(node.type,args)}
   const provider=args.provider;delete args.provider;if(provider!==undefined&&!["local","cloud","repository","chat","workspace"].includes(provider))throw fail("ctl_provider");
   if(args.path===undefined&&current&&(["file","folder"].includes(node.type)||key==="execute<ps>")){const chosen=aliases.get(current);args.path=chosen.path;if(chosen.deviceId){if(args.deviceId&&args.deviceId!==chosen.deviceId)throw fail("environment_device_mismatch");args.deviceId=chosen.deviceId}}
   if(key==="search<rag>"&&args.path==="@all"){if(provider&&provider!=="local")throw fail("ctl_provider");const {deviceOffset=0,...queryArgs}=args;const page=await environmentPage({deviceId:args.deviceId,offset:deviceOffset}),hits=[],scopes=[],roots=page.environments.filter(x=>x.mask===undefined||(x.mask&8)!==0);for(const e of roots.slice(0,16)){guard();try{const v=await route(node,{...queryArgs,path:e.path,provider:"local",...(e.deviceId?{deviceId:e.deviceId}:{})});hits.push(...(v.hits??[]));scopes.push({path:e.path,deviceId:e.deviceId,complete:v.complete,next:v.next})}catch(e2){scopes.push({path:e.path,deviceId:e.deviceId,complete:false,error:e2.code||"operation_failed"})}}return {hits:hits.sort((a,b)=>b.score-a.score).slice(0,args.limit??5),scopes,unavailable:page.unavailable,nextDeviceOffset:page.next,omittedRoots:Math.max(0,roots.length-16),complete:page.complete&&roots.length<=16&&scopes.every(s=>s.complete),note:"Bounded multi-environment search; follow per-scope coverage. Use deviceId and explicit path for omitted roots."}}
   if(typeof args.path==="string")args.path=await resolvePath(args.path,args);
   if(key==="execute<ps>"&&args.path!==undefined){if(args.cwd!==undefined)throw fail("ctl_arguments");args.cwd=args.path;delete args.path}if(typeof args.cwd==="string")args.cwd=await resolvePath(args.cwd,args);
   const absolute=typeof args.path==="string"&&/^[A-Za-z]:[\\/]/.test(args.path);
   let names=s.names.filter(n=>specs.has(n));
   const localName=n=>n.startsWith("fs_")||n==="ps_read_code"||n==="ps_replace_code";
   const scoped=names.some(n=>localName(n)||n.startsWith("repo_")||["list_repositories","list_entries","read_entry","read_attachment","create_attachment","read_document","read_pdf","read_visual","rag_read","rag_search","rag_json_summary","search_entries","list","metadata","read","create","write","mkdir","trash"].includes(n));
   if(absolute&&provider&&provider!=="local"&&provider!=="workspace")throw fail("ctl_provider");
   if(scoped){
    if(provider==="cloud")names=names.filter(n=>["list","metadata","read","create","write","mkdir","trash","download_chunk","upload_start","upload_status","upload_chunk"].includes(n));
    else if(provider==="local"||absolute)names=names.filter(localName);
    else if(provider==="repository")names=names.filter(n=>n.startsWith("repo_")||["list_repositories","list_entries","read_entry","read_attachment","rag_read","rag_search","rag_json_summary"].includes(n));
    else if(provider==="chat")names=names.filter(n=>!n.startsWith("repo_")&&!localName(n)&&!["list","metadata","read","create","write","mkdir","trash"].includes(n));
    else if(provider==="workspace")names=names.filter(n=>n.startsWith("workspace_"));
    else if(names.some(n=>!localName(n)))names=names.filter(n=>!localName(n));
   }
   if(key==="task<wait>"&&args.timeoutMs!==undefined&&(!Number.isSafeInteger(args.timeoutMs)||args.timeoutMs<250||args.timeoutMs>25000))throw fail("ctl_arguments");
   const waitMs=key==="task<wait>"?args.timeoutMs??10000:null;if(key==="task<wait>")delete args.timeoutMs;
   // Select a route that actually accepts the supplied parameters; never silently drop a device target.
   const matches=names.filter(n=>{const s=specs.get(n).inputSchema,p=s.properties??{};if(args.deviceId&&!p.deviceId)return false;if(key==="task<cancel_batch>")return true;return Object.keys(args).every(k=>own(p,k))&&(s.required??[]).every(k=>k==="deviceId"||own(args,k))});
   if(!matches.length)throw fail(names.length?"ctl_arguments":"ctl_unsupported_target");
   let name=matches[0];if(!provider&&!args.deviceId&&matches.length>1){const local=matches.filter(n=>!specs.get(n).inputSchema.properties?.deviceId);if(local.length===1)name=local[0];else if(local.length>1)throw fail("ctl_ambiguous_target")}
   const schema=specs.get(name).inputSchema,props=schema.properties??{};
   if(localName(name)&&absolute)args.path=args.path.replaceAll("/","\\");
   if(props.deviceId&&!args.deviceId)args.deviceId=await device({...args,path:args.path??args.cwd});
   if(name==="fs_read"&&args.length===undefined&&props.length)args.length=4096;
   if(name==="fs_read"&&args.encoding===undefined&&props.encoding)args.encoding="utf8";
   if(key==="task<cancel_batch>"){if(!Array.isArray(args.ids)||args.ids.length<1||args.ids.length>64||args.ids.some(x=>typeof x!=="string")||Object.keys(args).some(k=>!["ids","deviceId"].includes(k)))throw fail("ctl_arguments");const cancelled=[];for(const id of new Set(args.ids)){guard();try{cancelled.push({id,ok:true,result:await call(name,{id,...(args.deviceId?{deviceId:args.deviceId}:{})})})}catch(e){cancelled.push({id,ok:false,error:e.code||"operation_failed"})}}return {cancelled,ok:cancelled.every(x=>x.ok)}}
   if(Object.keys(args).some(k=>!own(props,k))||(schema.required??[]).some(k=>!own(args,k)))throw fail("ctl_arguments");
   if(key==="task<wait>"){const deadline=Date.now()+waitMs;do{guard();const v=unwrap(await call(name,args));if(v?.ended!=null||["completed","failed","cancelled","revoked","timeout","output_limit","interrupted"].includes(v?.state)){if(v.state!=="completed")throw fail("task_failed");return v}await new Promise(r=>setTimeout(r,Math.min(250,Math.max(0,deadline-Date.now()))))}while(Date.now()<deadline);throw fail("task_wait_timeout")}
   const value=unwrap(await call(name,args));return name==="ps_execute"&&args.deviceId&&value&&typeof value==="object"?{...value,deviceId:args.deviceId}:value;
  }
  function safeGroup(n){return n.kind==="call"?(readOnlyKey(n)||n.action==="execute"&&n.type==="ps"&&n.entries.some(([k,v])=>k==="parallel"&&v.kind==="literal"&&v.value===true))&&!n.label&&!n.entries.some(([,v])=>hasRef(v)):safeGroup(n.left)&&safeGroup(n.right)}
  async function run(n,awaitCompletion=false){guard();if(n.kind!=="call"){if(n.kind==="parallel"&&safeGroup(n)){const a=await Promise.all([run(n.left,awaitCompletion),run(n.right,awaitCompletion)]);return {ok:a.every(x=>x.ok),results:a}}const a=await run(n.left,awaitCompletion||n.kind==="success"||n.kind==="sequence"||n.kind==="parallel");if(n.kind==="success"&&!a.ok)return {ok:false,results:[a,{ok:false,error:"dependency_failed",skipped:true}]};const b=await run(n.right,awaitCompletion);return {ok:a.ok&&b.ok,results:[a,b]}}
   const started=Date.now();try{const args=Object.fromEntries(n.entries.map(([k,v])=>[k,evalValue(v)]));let value=await gate.run(true,()=>route(n,args));if(awaitCompletion&&n.action==="execute"&&n.type==="ps"&&value?.id){try{const waited=await route({action:"task",type:"wait"},{id:value.id,...((args.deviceId??value.deviceId)?{deviceId:args.deviceId??value.deviceId}:{})});value={...value,...waited}}catch(e){return {ok:false,error:e.code||"task_wait_failed",result:value}}}guard();if(value?.ok===false||value?.error&&n.action!=="task")throw fail(typeof value.error==="string"?value.error:"operation_failed");if(n.label)results.set(n.label,value);record({operation:n.action+"<"+n.type+">",ok:true,durationMs:Date.now()-started});return {ok:true,result:value}}catch(e){const code=typeof e?.code==="string"&&/^[a-zA-Z0-9_]{1,64}$/.test(e.code)?e.code:"operation_failed";record({operation:n.action+"<"+n.type+">",ok:false,durationMs:Date.now()-started,error:code});return {ok:false,error:code}}}
  return run(ast);
 }
 return {manual,invoke,async call(name,args={}){guard();if(!args||typeof args!=="object"||Array.isArray(args))throw fail("ctl_arguments");if(name==="manual"&&Object.keys(args).every(k=>k==="key")&&(args.key===undefined||typeof args.key==="string"))return manual(args.key??null);if(["invoke","invoke_batch"].includes(name)&&Object.keys(args).length===1&&typeof args.command==="string")return invoke(args.command);throw fail("ctl_arguments")}};
}
