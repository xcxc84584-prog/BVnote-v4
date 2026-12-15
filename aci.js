// Pure transaction shared by the Durable Object and the offline test harness.
export const config=Object.freeze({path:"/user/aci",poll:1500,activePoll:250,idlePoll:6000,heartbeat:5000,retry:375,retryMax:6000,offline:30000,lease:60000,timeout:10000,
 retention:7*86400000,maxTasks:192,maxBytes:110000,maxPrompt:12000,maxResult:16000,age:30000,maxLevel:7,page:40,maxDepth:12});
const C=config;
function check(ok,code="invalid_arguments"){if(!ok)throw Error(code)}
export function levelForAgent(value){
 check(Number.isInteger(value)&&value>=1&&value<=C.maxLevel,"invalid_level");
 return value;
}
const definitions={
 agent_trigger:"operation_id prompt level?",agent_set_level:"operation_id level",agent_message:"operation_id prompt",
 agent_status:"",agent_context:"",agent_list:"",task_board_info:"",
 task_publish:"operation_id prompt priority? dependencies?",task_claim:"task_id?",task_list:"cursor? limit?",
 task_get:"task_id",task_result:"task_id",task_cancel:"task_id",task_report:"task_id lease_id progress",
 task_heartbeat:"task_id lease_id",task_release:"task_id lease_id",task_complete:"task_id lease_id result",
 task_fail:"task_id lease_id result",task_uncertain:"task_id lease_id result",task_reconcile:"task_id resolution result",
 map_info:"",map_list_nodes:"cursor? limit? parent_id?",map_get_node:"node_id cursor? limit?",
 map_create_node:"parent_id name",map_copy_node:"source_id parent_id name",map_delete_node:"node_id",
 map_rename_node:"node_id name",map_move_node:"node_id x y",map_link_nodes:"source_id target_id action",
 map_send_message:"node_id content",map_list_messages:"node_id cursor? limit?",
 map_create_attachment:"parent_id filename content",map_read_attachment:"node_id file_id? offset? limit?"
};
export const isMap=name=>name.startsWith("map_");
export const isMapRead=name=>/^map_(info|list_nodes|get_node|list_messages|read_attachment)$/.test(name);
export const permission=name=>name==="map_delete_node"?"trash":/^(map_(info|list_nodes|get_node|list_messages|read_attachment)|agent_(status|context|list)|task_(board_info|list|get|result))$/.test(name)?"read":"write";
export const tools=Object.entries(definitions).map(([name,fields])=>{
 const keys=fields?fields.split(" "):[];
 if(isMap(name))keys.unshift("operation_id");
 const properties={},required=[];
 for(const field of keys){
  const key=field.replace("?","");
  if(!field.endsWith("?"))required.push(key);
  properties[key]=key==="level"?{type:"integer",minimum:1,maximum:C.maxLevel}:
   ["priority","progress","cursor","limit","offset","x","y"].includes(key)?{type:"integer"}:{type:"string"};
 }
 const description=name==="map_get_node"?"Get node metadata. Attachment files are paginated by cursor and limit; use nextFileCursor to continue.":name==="map_read_attachment"?"Read attachment bytes in base64. Provide file_id from map_get_node when a node contains multiple files.":isMap(name)?"Queue on paired MAP. Poll task_result by returned id. Attachment content is base64. Link action add/remove.":
  name==="agent_trigger"?"Start the paired API Key Agent asynchronously. Optional integer level 1–7. Poll task_result.":
  name==="agent_set_level"?"Set the active chat autonomy to L1–L7 when idle. L8 is user-only.":
  name==="task_publish"?"Publish shared work. Dependencies are comma-separated existing task IDs. Priority 0–9.":
  name==="agent_message"?"Post an informational message without execution.":
  name==="task_claim"?"Atomically claim eligible shared work. API agents can claim task_publish work, including their own pending dependencies. Execute it within the current turn and report with its lease; never wait indefinitely for another agent.":"Shared task board: "+name;
 return {name,description,inputSchema:{type:"object",properties,required,additionalProperties:false}};
});
export const catalog=Object.fromEntries(tools.map(t=>[t.name,t]));
const terminal=t=>["DONE","FAILED","CANCELLED"].includes(t.state);
const summary=({lease,args,signature,...t})=>t;
function validate(name,args){
 check(Object.hasOwn(catalog,name)&&args&&typeof args==="object"&&!Array.isArray(args));
 const {properties,required}=catalog[name].inputSchema;
 check(required.every(k=>Object.hasOwn(args,k)));
 for(const [k,v] of Object.entries(args)){
  check(Object.hasOwn(properties,k));
  if(k==="level")levelForAgent(v);
  else if(properties[k].type==="integer")check(Number.isSafeInteger(v));
  else check(typeof v==="string"&&v.trim()&&v.length<=(k==="result"?C.maxResult:C.maxPrompt));
 }
}
export function applyBoard(board,actor,name,args={},now=Date.now()){
 validate(name,args);
 if(board.mapOnly&&["agent_trigger","agent_set_level","task_publish"].includes(name))throw Error("collaboration_required");
 const tasks=board.tasks??=[];
 board.revision??=0;
 const touch=t=>{t.revision=++board.revision;t.updated=now};
 const find=id=>tasks.find(t=>t.id===id);
 for(const t of tasks)if(t.state==="RUNNING"&&t.expires<=now){
  t.state="RECOVERY";delete t.lease;touch(t);
 }
 for(const t of tasks)if(t.state==="WAITING"){
  const deps=t.dependencies.map(find);
  if(deps.every(d=>d?.state==="DONE")){t.state="PENDING";touch(t)}
  else if(deps.some(d=>!d||terminal(d)&&d.state!=="DONE")){t.state="FAILED";t.result="dependency_failed";touch(t)}
 }
 const online=board.seen!=null&&now-board.seen<C.offline;
 const mcpRecentlySeen=board.mcpSeen!=null&&now-board.mcpSeen<C.offline;
 const counts=()=>tasks.reduce((a,t)=>{a[t.state]=(a[t.state]||0)+1;return a},{});
 if(["agent_list","agent_context","agent_status","task_board_info"].includes(name)){
  return {online,mcpRecentlySeen,revision:board.revision,level:board.level,map:board.map,mapOnly:board.mapOnly===true,scope:board.scope,
   counts:counts()};
 }
 if(name==="task_list"){
  const {cursor=0,limit=C.page}=args;check(cursor>=0&&limit>0&&limit<=C.page);
  return {revision:board.revision,items:tasks.slice().reverse().slice(cursor,cursor+limit).map(summary),total:tasks.length,online,mcpRecentlySeen,counts:counts()};
 }
 if(args.operation_id){
  check(args.operation_id.length<=128);
  const signature=JSON.stringify([name,Object.entries(args).sort()]);
  const prior=tasks.find(t=>t.operation===args.operation_id);
  if(prior){check(prior.signature===signature,"operation_conflict");return summary(prior)}
  // A claim only names existing predecessors, so an edge cannot close a cycle.
  check(tasks.length<C.maxTasks,"board_full");
  const dependencies=[...new Set(args.dependencies?.split(",").map(s=>s.trim())||[])];
  check(dependencies.every(id=>find(id)),"unknown_dependency");
  const depth=1+Math.max(0,...dependencies.map(id=>find(id).depth));
  const priority=args.priority??0;check(priority>=0&&priority<=9&&depth<=C.maxDepth);
  const t={id:crypto.randomUUID(),author:actor.id,operation:args.operation_id,signature,name,args,dependencies,depth,
   prompt:args.prompt,priority,created:now,state:dependencies.length?"WAITING":"PENDING",attempt:0};
  if(name==="agent_message")t.state="DONE";
  tasks.push(t);touch(t);return summary(t);
 }
 if(name==="task_claim"){
  const score=t=>t.priority+Math.floor((now-t.created)/C.age);
  const mapRunning=tasks.some(t=>t.state==="RUNNING"&&isMap(t.name));
  const task=tasks.filter(t=>t.state==="PENDING"&&(!args.task_id||args.task_id===t.id)&&
   (!isMap(t.name)||!mapRunning)&&(!actor.permissions||actor.permissions.includes(permission(t.name)))&&
   (!board.mapOnly||isMap(t.name))&&(!actor.workOnly||t.name==="task_publish")&&
   (t.name==="task_publish"||actor.host&&(!isMap(t.name)||board.map)))
   .sort((a,b)=>score(b)-score(a)||a.created-b.created)[0];
  if(!task)return {task:null,revision:board.revision};
  Object.assign(task,{state:"RUNNING",owner:actor.id,lease:crypto.randomUUID(),expires:now+C.lease,attempt:task.attempt+1});
  touch(task);
  return {task:{...summary(task),args:task.args,lease:task.lease}};
 }
 const task=find(args.task_id);check(task,"unknown_task");
 if(name==="task_get"||name==="task_result")return summary(task);
 if(name==="task_reconcile"){
  check(actor.host&&task.state==="RECOVERY"&&["DONE","FAILED","PENDING"].includes(args.resolution),"forbidden");
  check(!task.expires||now>=task.expires,"lease_still_active");
  task.reconciliation={resolution:args.resolution,note:args.result,at:now};task.reconciliations=(task.reconciliations||0)+1;
  task.state=args.resolution;delete task.lease;delete task.owner;delete task.expires;
  if(args.resolution==="PENDING"){delete task.result;delete task.progress}else task.result=args.result;
 }else if(name==="task_cancel"){
  check(!terminal(task)&&task.state!=="RECOVERY"&&(actor.host||task.author===actor.id),"forbidden");
  // A live executor may already have committed a side effect. Do not report a
  // clean cancellation until it is known that no work was performed.
  task.state=task.state==="RUNNING"?"RECOVERY":"CANCELLED";delete task.lease;
 }else{
  check(task.state==="RUNNING"&&task.owner===actor.id&&task.lease===args.lease_id,"stale_lease");
  if(name==="task_report"){check(args.progress>=0&&args.progress<=100);task.progress=args.progress}
  if(["task_complete","task_fail","task_uncertain"].includes(name)){
   task.state=name==="task_complete"?"DONE":name==="task_uncertain"?"RECOVERY":"FAILED";task.result=args.result;delete task.lease;
  }else if(name==="task_release"){
   check(task.name==="task_publish"||actor.host&&isMap(task.name));task.state="PENDING";delete task.lease;delete task.owner;
  }else task.expires=now+C.lease;
 }
 touch(task);return summary(task);
}
// No model-facing endpoint can start another paid turn or change autonomy.
export function collaborationTools(map,delegated){
 return tools.filter(t=>!["agent_trigger","agent_set_level","task_reconcile"].includes(t.name)&&
  (!isMap(t.name)||map));
}
// Keep JSON results parseable: never silently cut a serialized object in half.
export function encodeTaskResult(output){
 const text=typeof output==="string"?output:JSON.stringify(output);
 if(!text)return "ok";
 if(text.length<=C.maxResult)return text;
 return JSON.stringify({truncated:true,originalChars:text.length,preview:text.slice(0,Math.floor(C.maxResult/8))});
}
export async function executeTask(task,host){
 const a=task.args;
 if(isMap(task.name))return host.mapCommand(task.name,a);
 if(task.name==="agent_set_level")return host.setLevel(levelForAgent(a.level));
 if(!["agent_trigger","task_publish"].includes(task.name))throw Error("invalid_operation");
 const level=levelForAgent(a.level===undefined?Math.min(host.level(),C.maxLevel):a.level);
 return host.respond(a.prompt,level);
}
