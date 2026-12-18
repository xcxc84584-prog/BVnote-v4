import {validProAudit} from "./ps-contract.js";
import {validFile,isHash,CHUNK_BYTES} from "./file-contract.js";
import {PRO_PATH,MAX_BATCH,MAX_PAGE,MAX_BYTES,uuid,plain,size,validOperation} from "./contract.js";
const reply=(v,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"no-store"}});
const encode=s=>new TextEncoder().encode(s);
const hex=a=>Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,"0")).join("");
export async function workspaceFor(owner){
 const h=hex(await crypto.subtle.digest("SHA-256",encode("cluster-note-pro:v1:"+owner)));
 return h.slice(0,8)+"-"+h.slice(8,12)+"-4"+h.slice(13,16)+"-8"+h.slice(17,20)+"-"+h.slice(20,32);
}
const nodeRow=r=>({id:r.node_id,parent:r.parent_id,kind:r.kind,name:r.name,metadata:r.metadata,revision:Number(r.revision),deleted:r.deleted});
export async function boundedJSON(req){
 const reader=req.body?.getReader();if(!reader)throw Error("invalid_body");
 let total=0;const parts=[];
 try {while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BYTES){await reader.cancel();throw Error("too_large")}parts.push(value)}}
 finally{reader.releaseLock()}
 const content=new Uint8Array(total);let offset=0;for(const p of parts){content.set(p,offset);offset+=p.length}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(content));
}
export async function handleProStorage(req,{owner,sql}){
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
 const op=new URL(req.url).pathname.slice(PRO_PATH.length+1);
 if(!["init","get","list","lookup","push","stage","stage_status","chunk","ps_push","ps_list"].includes(op))return reply({error:"unknown_operation"},404);
 let b;try{b=await boundedJSON(req)}catch(e){return reply({error:e.message==="too_large"?"too_large":"invalid_body"},e.message==="too_large"?413:400)}
 if(!plain(b))return reply({error:"invalid_body"},400);
 const workspace=await workspaceFor(owner);
 // Transaction-local role and tenant: pooled requests cannot inherit prior tenant state.
 const run=async queries=>{
  const result=await sql.transaction([sql`SET LOCAL ROLE pro_runtime`,sql`SELECT set_config('pro.owner_id',${owner},true)`,...queries]);return result.slice(2);
 };
 try{
  if(op==="init"){
   if(!uuid(b.deviceId))return reply({error:"invalid_device"},400);
   const results=await run([
    sql`INSERT INTO pro.workspaces(owner_id,workspace_id) VALUES(${owner},${workspace}) ON CONFLICT DO NOTHING`,
    sql`INSERT INTO pro.devices(owner_id,workspace_id,device_id) VALUES(${owner},${workspace},${b.deviceId}) ON CONFLICT DO NOTHING`,
    sql`SELECT revoked_at FROM pro.devices WHERE owner_id=${owner} AND workspace_id=${workspace} AND device_id=${b.deviceId}`
   ]);
   if(!results[2]?.length||results[2][0].revoked_at)return reply({error:"device_revoked"},403);
   return reply({workspace,features:{lookup:true,resume:true}});
  }
  if(op==="get"){
   if(!uuid(b.id))return reply({error:"invalid_id"},400);
   const [rows]=await run([sql`SELECT node_id,parent_id,kind,name,metadata,revision,deleted FROM pro.nodes WHERE owner_id=${owner} AND workspace_id=${workspace} AND node_id=${b.id}`]);
   return reply({node:rows.length?nodeRow(rows[0]):null});
  }
  if(op==="ps_push"){
   if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>8||!b.rows.every(validProAudit)||new Set(b.rows.map(r=>r.id)).size!==b.rows.length)return reply({error:"invalid_ps_batch"},400);
   await run([sql`INSERT INTO pro.ps_logs(owner_id,workspace_id,log_id,task_id,execution_location,metadata,created_at) SELECT ${owner},${workspace},(r->>'id')::uuid,r->>'id',r->'psRecord'->'executionLocation',r,(r->>'createdAt')::timestamptz FROM jsonb_array_elements(${JSON.stringify(b.rows)}::jsonb) r ON CONFLICT(owner_id,workspace_id,log_id) DO NOTHING`]);
   return reply({ids:b.rows.map(r=>r.id)});
  }
  if(op==="ps_list"){
   if(!Number.isSafeInteger(b.offset)||b.offset<0||b.offset>10000||!Number.isSafeInteger(b.limit)||b.limit<1||b.limit>100)return reply({error:"invalid_page"},400);
   const [rows,counts]=await run([sql`SELECT metadata FROM pro.ps_logs WHERE owner_id=${owner} AND workspace_id=${workspace} ORDER BY created_at DESC,log_id DESC LIMIT ${b.limit} OFFSET ${b.offset}`,sql`SELECT count(*)::int AS total FROM pro.ps_logs WHERE owner_id=${owner} AND workspace_id=${workspace}`]);
   const total=counts[0].total;return reply({items:rows.map(r=>r.metadata).filter(validProAudit),total,next:rows.length&&b.offset+rows.length<total?b.offset+rows.length:null});
  }
  if(op==="lookup"){
   if(!(b.parent===null||uuid(b.parent))||typeof b.name!=="string"||!b.name||b.name.length>255)return reply({error:"invalid_entry"},400);
   const [rows]=await run([sql`SELECT node_id,parent_id,kind,name,metadata,revision,deleted FROM pro.nodes WHERE owner_id=${owner} AND workspace_id=${workspace} AND parent_id IS NOT DISTINCT FROM ${b.parent}::uuid AND name=${b.name} AND NOT deleted AND metadata ? 'fsType' LIMIT 1`]);
   return reply({node:rows.length?nodeRow(rows[0]):null});
  }
  if(op==="list"){
   if(!(b.parent===null||uuid(b.parent))||!(b.cursor==null||uuid(b.cursor)))return reply({error:"invalid_page"},400);
   const [rows]=await run([sql`SELECT node_id,parent_id,kind,name,metadata,revision,deleted FROM pro.nodes WHERE owner_id=${owner} AND workspace_id=${workspace} AND parent_id IS NOT DISTINCT FROM ${b.parent}::uuid AND deleted=false AND (${b.cursor??null}::uuid IS NULL OR node_id>${b.cursor??null}::uuid) ORDER BY node_id LIMIT ${MAX_PAGE+1}`]);
   const nodes=rows.slice(0,MAX_PAGE).map(nodeRow);
   return reply({nodes,cursor:rows.length>MAX_PAGE?nodes.at(-1).id:null});
  }
  if(op==="stage_status"){
   if(!uuid(b.deviceId)||!uuid(b.operationId)||!uuid(b.id)||!Number.isSafeInteger(b.revision)||b.revision<1)return reply({error:"invalid_chunk"},400);
   const [rows]=await run([sql`SELECT part FROM pro.file_staging s WHERE s.owner_id=${owner} AND s.workspace_id=${workspace} AND s.device_id=${b.deviceId} AND s.operation_id=${b.operationId} AND s.node_id=${b.id} AND s.revision=${b.revision} AND EXISTS(SELECT 1 FROM pro.devices d WHERE d.owner_id=s.owner_id AND d.workspace_id=s.workspace_id AND d.device_id=s.device_id AND d.revoked_at IS NULL) ORDER BY part`]);
   return reply({parts:rows.map(r=>r.part)});
  }
  if(op==="stage"){
   if(!uuid(b.deviceId)||!uuid(b.operationId)||!uuid(b.id)||!Number.isSafeInteger(b.revision)||b.revision<1||!Number.isInteger(b.part)||b.part<0||b.part>255||!isHash(b.hash)||typeof b.content!=="string"||b.content.length>Math.ceil(CHUNK_BYTES/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.content))return reply({error:"invalid_chunk"},400);
   const [rows]=await run([sql`SELECT pro.stage_file_chunk(${owner},${workspace},${b.deviceId},${b.operationId},${b.id},${b.revision},${b.part},decode(${b.content},'base64'),${b.hash}) AS ack`]);
   return reply({ack:rows[0]?.ack===true});
  }
  if(op==="chunk"){
   if(!uuid(b.id)||!Number.isSafeInteger(b.revision)||b.revision<1||!Number.isInteger(b.part)||b.part<0||b.part>255)return reply({error:"invalid_chunk"},400);
   const [rows]=await run([sql`SELECT replace(encode(c.payload,'base64'),chr(10),'') AS content,c.checksum AS hash FROM pro.chunks c JOIN pro.objects o ON (o.owner_id,o.workspace_id,o.object_id,o.revision)=(c.owner_id,c.workspace_id,c.object_id,c.revision) JOIN pro.nodes n ON (n.owner_id,n.workspace_id,n.node_id)=(o.owner_id,o.workspace_id,o.node_id) WHERE c.owner_id=${owner} AND c.workspace_id=${workspace} AND c.object_id=${b.id} AND c.revision=${b.revision} AND c.chunk_no=${b.part} AND NOT n.deleted`]);
   return rows.length?reply(rows[0]):reply({error:"not_found"},404);
  }
  if(!uuid(b.deviceId)||!Array.isArray(b.operations)||!b.operations.length||b.operations.length>MAX_BATCH||!b.operations.every(op=>validOperation(op)&&(!Object.hasOwn(op.node.metadata,"file")||validFile(op.node.metadata.file)))||size(b.operations)>MAX_BYTES)return reply({error:"invalid_batch"},400);
  const operations=await Promise.all(b.operations.map(async operation=>({...operation,digest:hex(await crypto.subtle.digest("SHA-256",encode(JSON.stringify(operation))))})));
  const [rows]=await run([sql`SELECT pro.apply_file_batch(${owner},${workspace},${b.deviceId},${JSON.stringify(operations)}::jsonb) AS results`]);
  return reply({results:rows[0].results});
 }catch(e){
  // Do not reveal SQL text, credentials, paths, or row values.
  return reply({error:"pro_storage_unavailable"},503);
 }
}
