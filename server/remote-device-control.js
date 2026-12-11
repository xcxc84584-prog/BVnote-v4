import {issueRemoteDevice,revokeRemoteDevice,resetRemoteDevices} from "./remote-device-grants.js";
import {REMOTE_AGENT,validRemoteId,remoteGrantExpiry} from "../remote-agent-protocol.js";
export const REMOTE_DEVICE_PATH=REMOTE_AGENT.paths.device;
const A=REMOTE_AGENT.deviceActions;
const json=(value,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
export async function remoteDeviceControl(req,sql,claims,invalidate=async()=>{}){
 const trace=crypto.randomUUID(),start=Date.now();let status=500,operation="unknown";
 const reply=(v,s=200)=>{status=s;return json({...v,trace},s)};
 try{
  if(!claims?.sub)return reply({error:"unauthorized"},401);
  if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
  if(Number(req.headers.get("Content-Length"))>4096)return reply({error:"too_large"},413);
  const raw=await req.text();if(new TextEncoder().encode(raw).length>4096)return reply({error:"too_large"},413);
  let b;try{b=JSON.parse(raw)}catch{return reply({error:"invalid_json"},400)}
  if(!b||typeof b!=="object"||Array.isArray(b))return reply({error:"invalid_arguments"},400);
  if(b.action===A.list){
   operation="list";
   const devices=await sql`SELECT device_id,expires_at,revoked_at FROM cn_remote_devices WHERE owner=${claims.sub} ORDER BY device_id LIMIT 100`;
   return reply({devices});
  }
  if(b.action===A.reset){
   operation=A.reset;
   if(b.confirm!==true)return reply({error:"confirmation_required"},409);
   if(Object.keys(b).some(k=>k!=="action"&&k!=="confirm"))return reply({error:"invalid_arguments"},400);
   const removed=await resetRemoteDevices(sql,claims.sub,trace,start);
   let invalidationPending=0;
   for(let i=0;i<removed.length;i+=REMOTE_AGENT.statusBatch){
    const results=await Promise.allSettled(removed.slice(i,i+REMOTE_AGENT.statusBatch).map(async row=>invalidate(row.device_id)));
    invalidationPending+=results.filter(result=>result.status==="rejected").length;
   }
   if(invalidationPending)console.warn(REMOTE_AGENT.resetEvent,{trace,invalidationPending});
   return reply({ok:true,removed:removed.length,invalidationPending});
  }
  if(!validRemoteId(b.deviceId))return reply({error:"invalid_device"},400);
  if(b.action===A.issue){
   operation="issue";
   if(b.confirm!==true)return reply({error:"confirmation_required"},409);
   try{remoteGrantExpiry(b.durationMinutes)}catch{return reply({error:"invalid_duration"},400)}
   const result=await issueRemoteDevice(sql,claims.sub,b.deviceId,b.durationMinutes);try{await invalidate(b.deviceId)}catch{}return reply(result);
  }
  if(b.action===A.revoke){
   operation="revoke";
   const revoked=await revokeRemoteDevice(sql,claims.sub,b.deviceId);try{await invalidate(b.deviceId)}catch{}return reply({ok:true,revoked});
  }
  return reply({error:"unknown_operation"},400);
 }catch{return reply({error:"remote_device_control_failed"},503)}
 finally{
  const durationMs=Date.now()-start,ok=status<400;
  console.info("remote_device_http",{trace,operation,status,durationMs});
  if(operation===A.reset&&claims?.sub)try{
   await sql`INSERT INTO cn_logs(owner,id,ts,kind,event,status,duration_ms,ok) SELECT id,${crypto.randomUUID()}::uuid,clock_timestamp(),${ok?"http":"error"},${REMOTE_AGENT.resetEvent+":http:"+trace},${status},${durationMs},${ok} FROM cn_users WHERE id=${claims.sub}`;
  }catch{console.warn("remote_device_log_unavailable",{trace})}
 }
}
