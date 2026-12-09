import {CORE} from "../linkcore.js";
const A=CORE.agentAPI;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json=(v,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error,status=400)=>json({error},status);
export async function checkNeonGrant(sql,c){
 if(c?.provider!=="neon"||!["agent_storage","plugin_mcp"].includes(c.role)||!UUID.test(c.jti||"")||!UUID.test(c.folder||"")||c.scope!=="root"||!Array.isArray(c.permissions)||c.allowall!==false)return false;
 const [r]=await sql`SELECT g.id FROM cn_neon_agent_grants g JOIN cn_users u ON u.id=g.owner JOIN cn_neon_entries e ON e.owner=g.owner AND e.id=g.root_id WHERE g.id=${c.jti}::uuid AND g.owner=${c.sub} AND g.root_id=${c.folder}::uuid AND g.permissions=${JSON.stringify(c.permissions)}::jsonb AND (g.expires_at IS NULL OR g.expires_at>clock_timestamp()) AND u.member_since IS NOT NULL AND u.blacklisted_at IS NULL AND e.parent_id IS NULL`;
 return !!r;
}
export async function neonGrantControl(req,sql,c,sign){
 if(c?.role!=="user"||!c.sub)return fail("unauthorized",401);
 if(req.method!=="POST")return fail("method_not_allowed",405);
 const raw=await req.text();if(raw.length>4096)return fail("too_large",413);
 let b;try{b=JSON.parse(raw)}catch{return fail("invalid_json")}
 if(!b||typeof b!=="object"||Array.isArray(b))return fail("invalid_request");
 if(b.action==="list"){const rows=await sql`SELECT id,permissions,created_at,expires_at,false AS allowall FROM cn_neon_agent_grants WHERE owner=${c.sub} AND (expires_at IS NULL OR expires_at>clock_timestamp()) ORDER BY created_at DESC LIMIT ${A.maxActiveGrants}`;return json({grants:rows})}
 if(b.action==="revoke"){if(b.confirm!==true||(!UUID.test(b.id||"")&&b.all!==true))return fail("confirmation_required",409);
 const rows=await sql`WITH locked AS (SELECT id FROM cn_users WHERE id=${c.sub} FOR UPDATE) DELETE FROM cn_neon_agent_grants g USING locked l WHERE g.owner=l.id AND (${b.all===true} OR g.id=${UUID.test(b.id||"")?b.id:null}::uuid) RETURNING g.id`;return json({ok:true,revoked:rows.length})}
 if(b.action!=="grant"||b.confirm!==true)return fail("confirmation_required",409);
 const minutes=b.durationMinutes??A.defaultGrantMinutes,permissions=b.permissions;
 if(!Number.isSafeInteger(minutes)||minutes<A.minGrantMinutes||minutes>A.maxGrantMinutes||!Array.isArray(permissions)||!permissions.includes("read")||new Set(permissions).size!==permissions.length||permissions.some(p=>!A.permissions.includes(p)))return fail("invalid_grant");
 const id=crypto.randomUUID(),seconds=minutes*60;
 const [r]=await sql`WITH locked AS (SELECT id FROM cn_users WHERE id=${c.sub} AND member_since IS NOT NULL AND blacklisted_at IS NULL FOR UPDATE) INSERT INTO cn_neon_agent_grants(id,owner,root_id,permissions,expires_at) SELECT ${id}::uuid,l.id,e.id,${JSON.stringify(permissions)}::jsonb,clock_timestamp()+${seconds}*interval '1 second' FROM locked l JOIN cn_neon_entries e ON e.owner=l.id AND e.parent_id IS NULL WHERE (SELECT count(*) FROM cn_neon_agent_grants g WHERE g.owner=l.id AND (g.expires_at IS NULL OR g.expires_at>clock_timestamp()))<${A.maxActiveGrants} RETURNING id,root_id,expires_at`;
 if(!r)return fail("membership_or_root_required",403);
 const token=await sign({role:"agent_storage",provider:"neon",sub:c.sub,jti:id,scope:"root",folder:r.root_id,permissions,allowall:false},seconds);
 return json({id,token,scope:"root",folder:r.root_id,provider:"neon",permissions,allowall:false,expiresIn:seconds,expires_at:r.expires_at},201);
}
