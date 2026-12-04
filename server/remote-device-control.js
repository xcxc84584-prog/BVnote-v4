import {issueRemoteDevice,revokeRemoteDevice} from "./remote-device-grants.js";
import {REMOTE_AGENT,validRemoteId,remoteGrantExpiry} from "../remote-agent-protocol.js";
export const REMOTE_DEVICE_PATH=REMOTE_AGENT.paths.device;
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
  if(b.action==="list"){
   operation="list";
   const devices=await sql`SELECT device_id,expires_at,revoked_at FROM cn_remote_devices WHERE owner=${claims.sub} ORDER BY device_id LIMIT 100`;
   return reply({devices});
  }
  if(!validRemoteId(b.deviceId))return reply({error:"invalid_device"},400);
  if(b.action==="issue"){
   operation="issue";
   if(b.confirm!==true)return reply({error:"confirmation_required"},409);
   try{remoteGrantExpiry(b.durationMinutes)}catch{return reply({error:"invalid_duration"},400)}
   const result=await issueRemoteDevice(sql,claims.sub,b.deviceId,b.durationMinutes);try{await invalidate(b.deviceId)}catch{}return reply(result);
  }
  if(b.action==="revoke"){
   operation="revoke";
   const revoked=await revokeRemoteDevice(sql,claims.sub,b.deviceId);try{await invalidate(b.deviceId)}catch{}return reply({ok:true,revoked});
  }
  return reply({error:"unknown_operation"},400);
 }catch{return reply({error:"remote_device_control_failed"},503)}
 finally{console.info("remote_device_http",{trace,operation,status,durationMs:Date.now()-start})}
}
