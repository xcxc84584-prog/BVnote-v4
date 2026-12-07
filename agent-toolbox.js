// CTL: bounded parser, registry-derived manual and dependency executor. No eval.
const fail=code=>Object.assign(new Error(code),{code});
const own=(o,k)=>Object.hasOwn(o,k);
const forbidden=new Set(["__proto__","prototype","constructor"]);
const maxNodes=64,maxDepth=24,maxSource=262144;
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
 spec("read<file>",["fs_read","read"],"Bounded read",true),
 spec("read<message>",["repo_read","read_entry"],"Read message",true),
 spec("read<attachment>",["repo_read_attachment","read_attachment"],"Read attachment range",true),
 spec("read<rag>",["fs_rag_read","repo_rag_read","rag_read"],"Byte offset text retrieval",true),
 spec("read<pdf>",["read_pdf"],"Read PDF page by attachment id",true),
 spec("read<image>",["read_visual"],"Read image by attachment id",true),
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
 const available=s=>s.key.startsWith("env<")?specs.has("env_list")||specs.has("workspace_roots"):s.names.some(n=>specs.has(n));
 const manual=(key=null)=>({protocol:"CTL",syntax:"action<type>(key:value)",operators:{";":"sequence","&&":"on_success","||":"parallel_when_safe"},precedence:["||","&&",";"],references:{"@":"authorized environment alias (device-scoped when env_add is available; otherwise invocation-local)","$":"named result field"},comment:"//",notes:["Use JSON values; Windows path F:/ or escaped backslashes.","Use ; between sequential expressions. A = read<file>(...) && create<file>(content:$A.content,...).","Manual lists available routes, not authority. Existing permission, confirmation and version checks apply.","Unknown-side-effect writes and PS are submitted serially unless PS explicitly declares parallel:true (caller asserts independence; not an OS sandbox). PS returns task ID; && waits for successful completion within the bounded wait; use task<wait> for polling.","Use provider:local/cloud/repository/chat and deviceId if ambiguous. env<add> is not a grant. Call manual with key for full parameter schemas. search<rag> with path @all scans authorized environments with bounded coverage."],tools:CTL_REGISTRY.filter(s=>available(s)&&(!key||s.key===key)).map(s=>({syntax:s.key,description:s.note,readOnly:s.readOnly,routes:s.names.filter(n=>specs.has(n)).map(n=>key?{name:n,parameters:specs.get(n).inputSchema}:{name:n,required:specs.get(n).inputSchema.required??[]})}))});
 async function invoke(command){
  const ast=parseCTL(command),aliases=new Map(),results=new Map(),labels=new Set();let current=null;
  const check=node=>{if(node.kind==="call"){const s=registry.get(node.action+"<"+node.type+">");if(!s||!available(s))throw fail("ctl_unsupported");if(node.label){if(labels.has(node.label))throw fail("ctl_duplicate_label");labels.add(node.label)}}else{check(node.left);check(node.right)}};check(ast);
  const evalValue=v=>{if(v.kind==="literal")return v.value;if(v.kind==="array")return v.items.map(evalValue);if(v.kind==="object")return Object.fromEntries(v.entries.map(([k,x])=>[k,evalValue(x)]));if(!results.has(v.name))throw fail("ctl_missing_result");let x=results.get(v.name);for(const k of v.path){if(!x||typeof x!=="object"||!own(x,k))throw fail("ctl_missing_result");x=x[k]}return x};
  const unwrap=v=>v?.ok===true&&own(v,"value")?v.value:v;
  async function device(args){if(args.deviceId)return args.deviceId;if(defaultDevice)return defaultDevice;if(!specs.has("remote_devices"))return null;const v=unwrap(await call("remote_devices",{}));const d=v?.devices??[];if(d.length!==1)throw fail("device_required");return d[0].deviceId??d[0].device_id??d[0].id}
  async function environments(args){const name=specs.has("env_list")?"env_list":"workspace_roots";const schema=specs.get(name)?.inputSchema;const p={};if(schema?.properties?.deviceId)p.deviceId=await device(args);const v=unwrap(await call(name,p));const entries=Array.isArray(v)?v:v?.environments??v?.roots??[];return entries.map(x=>typeof x==="string"?{path:x}:x).filter(x=>typeof (x.path??x.root)==="string").map(x=>({...x,path:(x.path??x.root).replaceAll("\\","/")}))}
  const lower=p=>p.replaceAll("\\","/").replace(/\/+$/,"").toLowerCase();
  const inside=(path,base)=>lower(path)===lower(base)||lower(path).startsWith(lower(base)+"/");
  async function env(type,args){if(type==="remove"){const alias=args.alias??args.path;aliases.delete(alias);if(current===alias)current=null;if(specs.has("env_remove")){const props=specs.get("env_remove").inputSchema.properties;return call("env_remove",{alias,...(props.deviceId?{deviceId:await device(args)}:{})})}return {ok:true}}const entries=await environments(args);if(["list","status","refresh"].includes(type))return {environments:entries};let path=args.path??(args.alias&&(aliases.get(args.alias)??entries.find(e=>e.aliases?.includes(args.alias))?.path));if(typeof path!=="string"||!/^[A-Za-z]:[\\/]/.test(path)||!entries.some(e=>inside(path,e.path)))throw fail("environment_not_authorized");if(specs.has("fs_stat")&&!entries.some(e=>lower(path)===lower(e.path))){const props=specs.get("fs_stat").inputSchema.properties;await call("fs_stat",{path:path.replaceAll("/","\\"),...(props.deviceId?{deviceId:await device(args)}:{})})}if(args.alias!==undefined&&!/^[A-Za-z_][A-Za-z0-9_]*$/.test(args.alias))throw fail("ctl_identifier");const alias=args.alias??path;if(type==="add"&&specs.has("env_add")){const props=specs.get("env_add").inputSchema.properties;await call("env_add",{path:path.replaceAll("/","\\"),...(args.alias?{alias:args.alias}:{}),...(props.deviceId?{deviceId:await device(args)}:{})})}aliases.set(alias,path);if(type==="use")current=alias;return {path,alias,registered:true}}
  async function resolvePath(path,args){if(typeof path!=="string"||!path.startsWith("@"))return path;const m=/^@([A-Za-z_][A-Za-z0-9_]*)(?:\/(.*))?$/.exec(path);if(!m||m[1]==="all")throw fail("environment_reference");let root=aliases.get(m[1]);if(!root){const entries=await environments(args);const matches=entries.filter(x=>x.alias===m[1]||x.aliases?.includes(m[1])||/^[A-Za-z]:\/?$/.test(x.path)&&x.path[0].toLowerCase()===m[1].toLowerCase());if(matches.length!==1)throw fail("environment_reference");root=matches[0].path}return root.replace(/\/+$/,"")+(m[2]?"/"+m[2]:"/")}
  async function route(node,args){
   const key=node.action+"<"+node.type+">",s=registry.get(key);if(node.action==="env"){if(Object.keys(args).some(k=>!["path","alias","deviceId"].includes(k)))throw fail("ctl_arguments");return env(node.type,args)}
   const provider=args.provider;delete args.provider;if(provider!==undefined&&!["local","cloud","repository","chat","workspace"].includes(provider))throw fail("ctl_provider");
   if(args.path===undefined&&current&&(["file","folder"].includes(node.type)||key==="execute<ps>"))args.path=aliases.get(current);
   if(key==="search<rag>"&&args.path==="@all"){const environmentsList=await environments(args),hits=[],scopes=[];for(const e of environmentsList.filter(x=>x.mask===undefined||(x.mask&8)!==0).slice(0,16)){guard();try{const v=await route(node,{...args,path:e.path,...(e.deviceId?{deviceId:e.deviceId}:{})});hits.push(...(v.hits??[]));scopes.push({path:e.path,complete:v.complete,next:v.next})}catch(e2){scopes.push({path:e.path,complete:false,error:e2.code||"operation_failed"})}}return {hits:hits.sort((a,b)=>b.score-a.score).slice(0,args.limit??5),scopes,complete:false,note:"Bounded multi-environment search; follow per-scope coverage."}}
   if(typeof args.path==="string")args.path=await resolvePath(args.path,args);
   if(key==="execute<ps>"&&args.path!==undefined){if(args.cwd!==undefined)throw fail("ctl_arguments");args.cwd=args.path;delete args.path}if(typeof args.cwd==="string")args.cwd=await resolvePath(args.cwd,args);
   const absolute=typeof args.path==="string"&&/^[A-Za-z]:[\\/]/.test(args.path);
   let names=s.names.filter(n=>specs.has(n));
   if(provider==="cloud")names=names.filter(n=>!n.startsWith("fs_")&&!n.startsWith("repo_"));
   else if(provider==="local"||absolute)names=names.filter(n=>n.startsWith("fs_")||n==="ps_execute");
   else if(provider==="repository")names=names.filter(n=>n.startsWith("repo_")||["list_repositories","list_entries","read_entry","read_attachment","rag_read","rag_search","rag_json_summary"].includes(n));
   else if(provider==="chat")names=names.filter(n=>!n.startsWith("repo_")&&!n.startsWith("fs_"));
   else if(names.some(n=>!n.startsWith("fs_")))names=names.filter(n=>!n.startsWith("fs_"));
   if(!names.length)throw fail("ctl_unsupported_target");const name=names[0],schema=specs.get(name).inputSchema,props=schema.properties??{};
   if(name.startsWith("fs_")&&absolute)args.path=args.path.replaceAll("/","\\");
   if(props.deviceId&&!args.deviceId)args.deviceId=await device(args);
   if(!props.deviceId)delete args.deviceId;
   if(key==="task<cancel_batch>"){if(!Array.isArray(args.ids)||args.ids.length<1||args.ids.length>64||args.ids.some(x=>typeof x!=="string")||Object.keys(args).some(k=>!["ids","deviceId"].includes(k)))throw fail("ctl_arguments");const cancelled=[];for(const id of new Set(args.ids)){guard();try{cancelled.push({id,ok:true,result:await call(name,{id,...(args.deviceId?{deviceId:args.deviceId}:{})})})}catch(e){cancelled.push({id,ok:false,error:e.code||"operation_failed"})}}return {cancelled,ok:cancelled.every(x=>x.ok)}}
   if(Object.keys(args).some(k=>!own(props,k))||(schema.required??[]).some(k=>!own(args,k)))throw fail("ctl_arguments");
   if(key==="task<wait>"){for(let i=0;i<40;i++){guard();const v=unwrap(await call(name,args));if(v?.ended!=null||["completed","failed","cancelled","revoked","timeout","output_limit"].includes(v?.state)){if(v.state!=="completed")throw fail("task_failed");return v}await new Promise(r=>setTimeout(r,250))}throw fail("task_wait_timeout")}
   return unwrap(await call(name,args));
  }
  function safeGroup(n){return n.kind==="call"?(readOnlyKey(n)||n.action==="execute"&&n.type==="ps"&&n.entries.some(([k,v])=>k==="parallel"&&v.kind==="literal"&&v.value===true))&&!n.label&&!n.entries.some(([,v])=>hasRef(v)):safeGroup(n.left)&&safeGroup(n.right)}
  async function run(n,awaitCompletion=false){guard();if(n.kind!=="call"){if(n.kind==="parallel"&&safeGroup(n)){const a=await Promise.all([run(n.left,awaitCompletion),run(n.right,awaitCompletion)]);return {ok:a.every(x=>x.ok),results:a}}const a=await run(n.left,awaitCompletion||n.kind==="success"||n.kind==="sequence");if(n.kind==="success"&&!a.ok)return {ok:false,results:[a,{ok:false,error:"dependency_failed",skipped:true}]};const b=await run(n.right,awaitCompletion);return {ok:a.ok&&b.ok,results:[a,b]}}
   const started=Date.now();try{const args=Object.fromEntries(n.entries.map(([k,v])=>[k,evalValue(v)]));let value=await route(n,args);if(awaitCompletion&&n.action==="execute"&&n.type==="ps"&&value?.id){try{const waited=await route({action:"task",type:"wait"},{id:value.id,...(args.deviceId?{deviceId:args.deviceId}:{})});value={...value,...waited}}catch(e){return {ok:false,error:e.code||"task_wait_failed",result:value}}}guard();if(value?.ok===false||value?.error&&n.action!=="task")throw fail(typeof value.error==="string"?value.error:"operation_failed");if(n.label)results.set(n.label,value);record({operation:n.action+"<"+n.type+">",ok:true,durationMs:Date.now()-started});return {ok:true,result:value}}catch(e){const code=typeof e?.code==="string"&&/^[a-zA-Z0-9_]{1,64}$/.test(e.code)?e.code:"operation_failed";record({operation:n.action+"<"+n.type+">",ok:false,durationMs:Date.now()-started,error:code});return {ok:false,error:code}}}
  return run(ast);
 }
 return {manual,invoke,async call(name,args={}){guard();if(!args||typeof args!=="object"||Array.isArray(args))throw fail("ctl_arguments");if(name==="manual"&&Object.keys(args).every(k=>k==="key")&&(args.key===undefined||typeof args.key==="string"))return manual(args.key??null);if(["invoke","invoke_batch"].includes(name)&&Object.keys(args).length===1&&typeof args.command==="string")return invoke(args.command);throw fail("ctl_arguments")}};
}
