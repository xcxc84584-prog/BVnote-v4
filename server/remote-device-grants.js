import {REMOTE_AGENT,validRemoteId,validRemoteCredential,remoteGrantExpiry} from "../remote-agent-protocol.js";
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
export async function credentialDigest(value){
 if(!validRemoteCredential(value))throw Error("invalid_credential");
 return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))));
}
export async function issueRemoteDevice(sql,owner,deviceId,minutes){
 if(!owner||!validRemoteId(deviceId))throw Error("invalid_device");
 const expiry=remoteGrantExpiry(minutes);
 const expiresAt=expiry===null?null:new Date(expiry).toISOString();
 const credential=hex(crypto.getRandomValues(new Uint8Array(REMOTE_AGENT.credentialBytes)));
 const digest=await credentialDigest(credential);
 const rows=await sql`INSERT INTO cn_remote_devices(owner,device_id,digest,expires_at) VALUES(${owner},${deviceId}::uuid,${digest},${expiresAt}::timestamptz) ON CONFLICT(owner,device_id) DO UPDATE SET digest=excluded.digest,expires_at=excluded.expires_at,revoked_at=NULL RETURNING device_id`;
 if(!rows.length)throw Error("device_issue_failed");
 return {deviceId,credential,expiresAt};
}
export async function authenticateRemoteDevice(sql,owner,deviceId,credential){
 if(!owner||!validRemoteId(deviceId)||!validRemoteCredential(credential))return false;
 const digest=await credentialDigest(credential);
 const rows=await sql`SELECT device_id FROM cn_remote_devices WHERE owner=${owner} AND device_id=${deviceId}::uuid AND digest=${digest} AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())`;
 return rows.length===1;
}
export async function revokeRemoteDevice(sql,owner,deviceId){
 if(!owner||!validRemoteId(deviceId))throw Error("invalid_device");
 const rows=await sql`UPDATE cn_remote_devices SET revoked_at=now() WHERE owner=${owner} AND device_id=${deviceId}::uuid AND revoked_at IS NULL RETURNING device_id`;
 return rows.length===1;
}

 // All remote grants (including expired and revoked) are removed in one statement.
 // The audit row commits atomically with the deletion, without storing credentials.
export async function resetRemoteDevices(sql,owner,trace,start){
 if(!owner)throw Error("unauthorized");
 return sql`WITH removed AS (
 DELETE FROM cn_remote_devices WHERE owner=${owner} RETURNING device_id
 ), audit AS (
 INSERT INTO cn_logs(owner,id,ts,kind,event,status,duration_ms,ok)
 SELECT ${owner},${trace}::uuid,clock_timestamp(),'ui',${REMOTE_AGENT.resetEvent+":"+trace+":"}||count(*)::text,200,${Date.now()-start},true FROM removed
 ) SELECT device_id FROM removed`;
}
