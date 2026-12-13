import {featureDenial} from "../feature-access.js";
import {catalog,config as C,applyBoard,isMap,permission} from "../aci.js";
import {accountAccess} from "./account-lists.js";
import {bounded} from "./agent-storage.js";
const fail=(error,status=403)=>Response.json({error},{status});
const uuid=s=>typeof s==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s);
export function permitted(c,name){
 return c?.role==="plugin_mcp"&&c.scope==="root"&&name!=="task_reconcile"&&Object.hasOwn(catalog,name)&&
  ["read","execute",permission(name)].every(x=>c.permissions?.includes(x));
}
async function dispatch(env,owner,grant,body){
 if(!env.REMOTE_AGENT)return fail("unavailable",503);
 const id=env.REMOTE_AGENT.idFromName(JSON.stringify(["aci",owner,grant]));
 return env.REMOTE_AGENT.get(id).fetch("https://internal/aci",{method:"POST",body:JSON.stringify(body)});
}
export async function hostRequest(req,env,sql,c){
 if(!c||req.method!=="POST")return fail("unauthorized",401);
 let b;
 try{b=JSON.parse(new TextDecoder().decode(await bounded(req.body,C.maxBytes)))}catch{return fail("invalid_request",400)}
 if(!uuid(b?.grant)||!uuid(b.client)||typeof b.scope!=="string"||!/^[0-9a-f]{64}$/.test(b.scope)||typeof b.name!=="string")return fail("invalid_request",400);
 const access=await accountAccess(sql,c.sub);
 const reason=featureDenial("collaboration",access);if(reason)return fail(reason);
 const [grant]=await sql`SELECT g.permissions FROM cn_agent_grants g JOIN cn_drive_bindings d ON d.owner=g.owner AND d.scope=g.scope AND d.folder_id=g.folder_id WHERE g.owner=${c.sub} AND g.id=${b.grant}::uuid AND g.scope='root' AND (g.expires_at IS NULL OR g.expires_at>now())`;
 if(b.mapOnly===true&&b.map!==true)return fail("invalid_arguments",400);
 if(!(b.mapOnly===true?["read","execute"]:["read","write","execute"]).every(p=>grant?.permissions?.includes(p)))return fail("grant_revoked");
 return dispatch(env,c.sub,b.grant,{name:b.name,args:b.args,scope:b.scope,map:b.map===true,mapOnly:b.mapOnly===true,level:b.level,permissions:grant.permissions,actor:{id:b.client,host:true,workOnly:b.workOnly===true,permissions:grant.permissions}});
}
export async function mcpRequest(env,sql,c,name,args){
 if(!permitted(c,name)||!uuid(c.jti))return {status:403,data:{error:"forbidden"}};
 const a=await accountAccess(sql,c.sub);
 const reason=featureDenial("collaboration",a);if(reason)return {status:403,data:{error:reason}};
 const r=await dispatch(env,c.sub,c.jti,{name,args,actor:{id:"mcp",host:false}});
 return {status:r.status,data:await r.json()};
}
// One binding per active grant. Never pick a new ROOT for a queued operation.
export async function boardRequest(storage,req){
 const {name,args,actor,scope,map,mapOnly,level,permissions}=await req.json();
 const started=Date.now();let outcome="error",code,taskId;
 try{
  const result=await storage.transaction(async tx=>{
   const now=Date.now();
   let route=await tx.get("route");
   if(actor.host&&name==="connect"){
    if(route&&route.client!==actor.id&&route.until>now)throw Error("host_busy");
    route={scope,client:actor.id,until:now+C.offline,mapOnly:mapOnly===true};
   }
   if(!route||actor.host&&(scope!==route.scope||route.client!==actor.id))throw Error("unpaired");
   const key="board:"+route.scope;
   const state=await tx.get(key)||{scope:route.scope,ids:[]};
   const {ids,...meta}=state;
   const keyFor=id=>key+":"+id;
   // One bounded storage read rather than one call per task.
   const records=new Map();for(let i=0;i<ids.length;i+=96){const batch=await tx.get(ids.slice(i,i+96).map(keyFor));for(const [k,v] of batch)records.set(k,v)}
   const tasks=ids.map(id=>records.get(keyFor(id))).filter(Boolean);
   const retained=new Set(tasks.flatMap(t=>t.dependencies));
   const board={...meta,tasks:tasks.filter(t=>!["DONE","FAILED","CANCELLED"].includes(t.state)||now-t.updated<C.retention||retained.has(t.id))};
   for(const t of tasks)if(!board.tasks.includes(t))await tx.delete(keyFor(t.id));
   if(actor.host){
    if(name==="disconnect"){await tx.delete("route");return {ok:true}}
    if((route.mapOnly===true)!==(mapOnly===true))throw Error("forbidden");
    board.map=map;board.mapOnly=route.mapOnly===true;board.level=level;board.seen=now;route.until=now+C.offline;await tx.put("route",route);
   }else if(route.until<=now&&name!=="agent_status")throw Error("host_offline");
   if(isMap(name)&&!board.map)throw Error("not_map");
   if(actor.host&&isMap(name)&&!permissions.includes(permission(name)))throw Error("forbidden");
   if(actor.host&&actor.workOnly&&name!=="task_claim")throw Error("invalid_arguments");
   if(!actor.host&&name==="connect")throw Error("forbidden");
   if(actor.host&&["agent_trigger","agent_set_level"].includes(name))throw Error("forbidden");
   if(!actor.host)board.mcpSeen=now;
   const op=name==="connect"?"agent_status":name;
   const result=applyBoard(board,actor,op,args,now);
   if(result.task&&actor.host&&!permissions.includes(permission(result.task.name)))throw Error("forbidden");
   const {tasks:current,...header}=board;
   for(const task of current)if(task.revision>(meta.revision||0)){
    if(new TextEncoder().encode(JSON.stringify(task)).length>C.maxBytes)throw Error("board_full");
    await tx.put(keyFor(task.id),task);
   }
   await tx.put(key,{...header,ids:current.map(t=>t.id)});
   return result;
  });
  outcome="ok";taskId=result.task?.id||result.id||args?.task_id;return Response.json(result);
 }catch(e){
  code=e.message;return fail(["invalid_arguments","invalid_level","host_busy","host_offline","unpaired","unknown_task","stale_lease","forbidden","not_map","collaboration_required","operation_conflict","unknown_dependency","board_full","lease_still_active"].includes(e.message)?e.message:"board_error",409);
 }finally{console.info("aci_board",{operation:Object.hasOwn(catalog,name)?name:"route",outcome,taskId:typeof taskId==="string"&&uuid(taskId)?taskId:undefined,errorCode:code&&/^[a-z_]{1,64}$/.test(code)?code:undefined,durationMs:Date.now()-started})}
}
