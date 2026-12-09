import {checkNeonGrant} from "./neon-agent-grants.js";
import {CORE} from "../linkcore.js";
import {validateGrant} from "./agent-storage.js";
import {validScope} from "./drive-oauth.js";
const A=CORE.agentAPI;
export function grantMinutes(b){const v=b.durationMinutes===undefined?A.defaultGrantMinutes:b.durationMinutes;return v===null||Number.isSafeInteger(v)&&v>=1&&v<=A.maxGrantMinutes?v:undefined}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json=(v,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error,status=400)=>json({error},status);
export async function checkAgentGrant(sql,c){if(c?.provider==="neon")return checkNeonGrant(sql,c);if(!c||!uuid.test(c.jti||"")||!validateGrant(c))return false;const [row]=await sql`SELECT g.id FROM cn_agent_grants g JOIN cn_drive_bindings b ON b.owner=g.owner AND b.scope=g.scope AND b.folder_id=g.folder_id WHERE g.id=${c.jti} AND g.owner=${c.sub} AND g.scope=${c.scope} AND g.folder_id=${c.folder} AND (g.expires_at IS NULL OR g.expires_at>now()) AND g.allowall=${c.allowall===true} AND g.permissions=${JSON.stringify(c.permissions)}::jsonb`;return !!row}
export async function cleanupAgentGrants(sql){await sql`DELETE FROM cn_agent_approvals WHERE expires_at<=now()`;await sql`DELETE FROM cn_agent_grants WHERE expires_at<=now()`;await sql`DELETE FROM cn_neon_agent_grants WHERE expires_at<=now()`}
export async function agentControl(req,env,sql,c,sign){
 const path=new URL(req.url).pathname,trace=crypto.randomUUID(),start=Date.now();let status=500;
 const respond=(v,s=200)=>{status=s;return json({...v,trace},s)};
 try{
 if(req.method!=="POST")return respond({error:"method_not_allowed"},405);
 if(Number(req.headers.get("Content-Length"))>4096)return respond({error:"too_large"},413);const raw=await req.text();if(raw.length>4096)return respond({error:"too_large"},413);let b;try{b=JSON.parse(raw)}catch{return respond({error:"invalid_json"},400)}if(!b||!validScope(b.scope))return respond({error:"invalid_scope"},400);
 if(path===A.grantsPath){const rows=await sql`SELECT id,permissions,allowall,expires_at,created_at FROM cn_agent_grants WHERE owner=${c.sub} AND scope=${b.scope} AND (expires_at IS NULL OR expires_at>now()) ORDER BY created_at DESC LIMIT ${A.maxActiveGrants}`;return respond({grants:rows})}
 if(path===A.revokePath){if(!uuid.test(b.id||"")&&b.all!==true)return respond({error:"invalid_grant"},400);if(b.all===true){await sql.transaction([sql`DELETE FROM cn_agent_grants WHERE owner=${c.sub} AND scope=${b.scope}`,sql`DELETE FROM cn_agent_approvals WHERE owner=${c.sub} AND scope=${b.scope}`]);return respond({ok:true})}const rows=await sql`DELETE FROM cn_agent_grants WHERE owner=${c.sub} AND scope=${b.scope} AND id=${b.id}::uuid RETURNING id`;return respond({ok:true,revoked:rows.length})}
 if(path===A.approvalPath){const minutes=grantMinutes(b);if(minutes===undefined)return respond({error:"invalid_duration"},400);if(b.confirm!==true)return respond({error:"confirmation_required"},409);const id=crypto.randomUUID();const [row]=await sql`INSERT INTO cn_agent_approvals(id,owner,scope,folder_id,expires_at,duration_minutes) SELECT ${id}::uuid,b.owner,b.scope,b.folder_id,now()+(${A.approvalSeconds}*interval '1 second'),${minutes}::integer FROM cn_drive_bindings b JOIN cn_drive_credentials c ON c.owner=b.owner WHERE b.owner=${c.sub} AND b.scope=${b.scope} RETURNING id`;return row?respond({approval:id,expiresIn:A.approvalSeconds}):respond({error:"not_configured"},409)}
 const all=path===A.allowallPath;if(!all&&path!==A.grantPath)return respond({error:"unknown_operation"},404);
 const grant=validateGrant({scope:b.scope,permissions:all?A.permissions:b.permissions});if(!grant)return respond({error:"invalid_grant"},400);if(all&&!uuid.test(b.approval||""))return respond({error:"confirmation_required"},409);
 const minutes=grantMinutes(b);if(minutes===undefined)return respond({error:"invalid_duration"},400);const id=crypto.randomUUID(),seconds=minutes===null?null:minutes*60;
 // One-time approval and grant creation share one SQL statement. Binding FK cascades on disconnect.
 let rows;
 if(all){rows=await sql`WITH used AS (DELETE FROM cn_agent_approvals WHERE id=${b.approval}::uuid AND owner=${c.sub} AND scope=${b.scope} AND expires_at>now() AND duration_minutes IS NOT DISTINCT FROM ${minutes}::integer RETURNING owner,scope,folder_id) INSERT INTO cn_agent_grants(id,owner,scope,folder_id,permissions,allowall,expires_at) SELECT ${id}::uuid,u.owner,u.scope,u.folder_id,${JSON.stringify(grant.permissions)}::jsonb,true,CASE WHEN ${seconds}::bigint IS NULL THEN NULL ELSE now()+(${seconds}::bigint*interval '1 second') END FROM used u JOIN cn_drive_bindings b ON b.owner=u.owner AND b.scope=u.scope AND b.folder_id=u.folder_id WHERE (SELECT count(*) FROM cn_agent_grants g WHERE g.owner=u.owner AND g.scope=u.scope AND (g.expires_at IS NULL OR g.expires_at>now()))<${A.maxActiveGrants} RETURNING folder_id`;}
 else{rows=await sql`INSERT INTO cn_agent_grants(id,owner,scope,folder_id,permissions,allowall,expires_at) SELECT ${id}::uuid,b.owner,b.scope,b.folder_id,${JSON.stringify(grant.permissions)}::jsonb,false,CASE WHEN ${seconds}::bigint IS NULL THEN NULL ELSE now()+(${seconds}::bigint*interval '1 second') END FROM cn_drive_bindings b JOIN cn_drive_credentials c ON c.owner=b.owner WHERE b.owner=${c.sub} AND b.scope=${b.scope} AND (SELECT count(*) FROM cn_agent_grants g WHERE g.owner=b.owner AND g.scope=b.scope AND (g.expires_at IS NULL OR g.expires_at>now()))<${A.maxActiveGrants} RETURNING folder_id`;}
 if(!rows.length)return respond({error:all?"approval_invalid_or_limit":"not_configured_or_limit"},409);
 return respond({id,token:await sign({role:"agent_storage",jti:id,sub:c.sub,scope:b.scope,folder:rows[0].folder_id,permissions:grant.permissions,allowall:all},seconds),scope:b.scope,permissions:grant.permissions,allowall:all,expiresIn:seconds});
 }catch{return respond({error:"agent_control_failed"},503)}finally{console.info("agent_control_http",{trace,operation:path,status,durationMs:Date.now()-start})}
}
