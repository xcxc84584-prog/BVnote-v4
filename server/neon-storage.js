import {CORE} from "../linkcore.js";
import {bounded,nameOK} from "./agent-storage.js";
import {paceCloudTransfer} from "./agent-transfer-settings.js";
const A=CORE.agentAPI,C=CORE.storageProvider.neon;
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const content=(v,max)=>typeof v==="string"&&v.length<=Math.ceil(max/3)*4&&v.length%4===0&&/^[A-Za-z0-9+/]*={0,2}$/.test(v)&&(!v.endsWith("==")||v.length>=4)&&(!v.endsWith("=")||v.length>=4)&&bytes(v)<=max;
const hash=v=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
const revision=v=>typeof v==="string"&&/^\d{1,18}$/.test(v);
const bytes=v=>v.length*3/4-(v.endsWith("==")?2:v.endsWith("=")?1:0);
export function validNeonOperation(op,b){
 if(!b||typeof b!=="object"||Array.isArray(b)||!Object.hasOwn(A.operations,op))return false;
 if(op==="status")return true;
 if(op==="list")return (b.parentId===undefined||uuid(b.parentId))&&(b.pageToken===undefined||uuid(b.pageToken))&&(b.pageSize===undefined||integer(b.pageSize,1,A.maxList))&&(b.name===undefined||nameOK(b.name))&&(b.since===undefined||revision(b.since))&&(b.revision===undefined||revision(b.revision))&&!(b.name!==undefined&&(b.since!==undefined||b.pageToken!==undefined||b.revision!==undefined))&&!(b.since!==undefined&&(b.pageToken!==undefined||b.revision!==undefined));
 if(op==="mkdir"||op==="create")return (b.parentId===undefined||uuid(b.parentId))&&nameOK(b.name)&&(op==="mkdir"||content(b.content,A.maxFileBytes));
 if(op==="upload_status")return uuid(b.session);
 if(op==="upload_chunk")return uuid(b.session)&&integer(b.offset,0,A.transferMaxBytes)&&content(b.content,A.chunkBytes)&&bytes(b.content)>0;
 if(!uuid(b.id))return false;
 if(op==="metadata")return true;
 if(op==="read")return b.ifVersion===undefined||uuid(b.ifVersion);
 if(op==="trash")return b.confirm===true&&(b.recursive===undefined||typeof b.recursive==="boolean");
 if(op!=="download_chunk"||b.version!==undefined){if(!uuid(b.version))return false;}
 if(op==="write")return content(b.content,A.maxFileBytes);
 if(op==="download_chunk")return integer(b.offset,0,A.transferMaxBytes)&&integer(b.length,1,A.chunkBytes)&&(b.ifHash===undefined||hash(b.ifHash));
 if(op==="upload_start")return uuid(b.parentId)&&nameOK(b.name)&&integer(b.total,1,A.transferMaxBytes)&&(b.uploadId===undefined||uuid(b.uploadId))&&(b.hashes===undefined||Array.isArray(b.hashes)&&b.hashes.length===Math.ceil(b.total/A.chunkBytes)&&b.hashes.every(hash));
 return false;
}
const codes={forbidden:403,member_required:403,not_found:404,root_protected:403,too_large:413,storage_conflict:409,version_conflict:409,directory_not_empty:409,confirmation_required:409,offset_conflict:409,upload_expired_or_completed:409,unknown_operation:404,invalid_content:500,hash_mismatch:409,invalid_hashes:400};
export async function handleNeonStorage(req,sql,owner,operation){
 const trace=crypto.randomUUID(),started=Date.now(),op=operation??new URL(req.url).pathname.slice(C.basePath.length+1);let status=500,bytesIn=0,bytesOut=0;
 const reply=(v,s=200)=>{status=s;return Response.json({ok:s<400,trace,...v},{status:s,headers:{"Cache-Control":"no-store"}})};
 try{
  if(!owner?.sub||!(owner.role==="user"||["agent_storage","plugin_mcp"].includes(owner.role)&&owner.provider==="neon"))return reply({error:"unauthorized"},401);
  if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
  if(!Object.hasOwn(A.operations,op))return reply({error:"unknown_operation"},404);
  const raw=await bounded(req.body,Math.ceil(A.chunkBytes/3)*4+A.maxBodyBytes);let b;try{b=JSON.parse(new TextDecoder().decode(raw))}catch{return reply({error:"invalid_json"},400)}
  if(owner.role!=="user"&&!owner.permissions?.includes(A.operations[op]))return reply({error:"forbidden"},403);
  if(op==="download_chunk"&&b?.length===undefined)b.length=A.chunkBytes;
  if(!validNeonOperation(op,b))return reply({error:"invalid_request"},400);
  // Only server-verified subject is passed to the database procedure; no owner in request JSON is trusted.
  if(typeof b.content==="string")bytesIn=bytes(b.content);
  // Check entitlement before reserving the shared per-account transfer capacity.
  const [a]=await sql`SELECT member_since,blacklisted_at FROM cn_users WHERE id=${owner.sub}`;
  if(!a||a.blacklisted_at)return reply({error:"forbidden"},403);
  if(!a.member_since)return reply({error:"member_required"},403);
  if(bytesIn)await paceCloudTransfer(sql,owner.sub,bytesIn);
  const [row]=await sql`SELECT cn_neon_operation(${owner.sub},${op},${JSON.stringify(b)}::jsonb,${A.maxFileBytes}::int,${A.chunkBytes}::int,${A.transferMaxBytes}::bigint,${A.maxList}::int,${A.uploadSessionSeconds}::int,${owner.role!=="user"?owner.jti:null}::uuid,${owner.role!=="user"?JSON.stringify(owner.permissions):null}::jsonb) AS result`;
  const data=row?.result;if(!data||typeof data!=="object")return reply({error:"invalid_response"},502);
  if(data.error)return reply({error:data.error},codes[data.error]||400);
  if(typeof data.content==="string"){bytesOut=bytes(data.content);await paceCloudTransfer(sql,owner.sub,bytesOut)}
  return reply(op==="status"?{...data,provider:"neon"}:data,op==="create"||op==="mkdir"?201:200);
 }catch(e){return reply({error:e.status?e.message:"server_error"},e.status||500)}
 finally{const durationMs=Date.now()-started;console.info(C.event,{trace,operation:Object.hasOwn(A.operations,op)?op:"unknown",status,durationMs,bytesIn,bytesOut});try{await sql`INSERT INTO cn_logs(owner,id,ts,kind,event,status,duration_ms,ok) SELECT id,${trace}::uuid,clock_timestamp(),${status<400?"http":"error"},${C.event+":"+ (Object.hasOwn(A.operations,op)?op:"unknown")+":"+trace},${status},${durationMs},${status<400} FROM cn_users WHERE id=${owner?.sub??""}`}catch{}}
}
