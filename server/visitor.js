import {CORE} from "../linkcore.js";
const C=CORE.auth.visitor;
const json=(value,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error,status)=>json({error},status);
const validGeneration=value=>typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const validVisitorClaim=c=>!!c&&Number.isSafeInteger(c.slot)&&c.slot>0&&validGeneration(c.generation)&&c.sub==="visitor:"+c.generation;
export const visitorAlias=slot=>"visitor("+slot+")";
export async function visitorSchemaReady(sql){const [r]=await sql`SELECT to_regclass('cn_visitor_slots') IS NOT NULL AND to_regprocedure('cn_login_visitor(bigint,uuid,timestamptz,integer,integer)') IS NOT NULL AS ready`;return r?.ready===true}
export async function cleanupVisitors(sql){if(await visitorSchemaReady(sql))await sql`SELECT cn_release_visitors(clock_timestamp())`}
export async function visitorRoute(req,sql,{claim,sign,sanitize,body}){
 const path=new URL(req.url).pathname,method=req.method;
 if(!await visitorSchemaReady(sql))return fail("visitor_schema_not_ready",503);
 if(path===C.loginPath&&method==="POST"){
  if(req.headers.has("Authorization")&&!validVisitorClaim(claim))return fail("visitor_expired",401);
  // Rate limit public allocations by a one-way IP digest; never retain the address in logs.
  const ip=req.headers.get("CF-Connecting-IP")||"unknown",digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip))),x=>x.toString(16).padStart(2,"0")).join("");
  const bucket=Math.floor(Date.now()/C.rateWindowMs);
  const [rate]=await sql`INSERT INTO cn_admin_attempts(key,bucket,attempts) VALUES(${"visitor:"+digest},${bucket},1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN cn_admin_attempts.bucket=excluded.bucket THEN cn_admin_attempts.attempts+1 ELSE 1 END,bucket=excluded.bucket RETURNING attempts`;
  if(rate.attempts>C.rateMax)return fail("rate_limit",429);
  const [v]=await sql`SELECT * FROM cn_login_visitor(${claim?.slot??null}::bigint,${claim?.generation??null}::uuid,clock_timestamp(),${C.ttlMs/1000}::integer,${C.maxSlots}::integer)`;
  if(!v)return fail(claim?"visitor_expired":"visitor_capacity",claim?401:503);
  const slot=Number(v.visitor_slot),generation=v.visitor_generation,sub="visitor:"+generation,expiresAt=Date.parse(v.visitor_expiry);
  if(!validVisitorClaim({slot,generation,sub})||!Number.isFinite(expiresAt))return fail("visitor_invalid",503);
  const token=await sign({role:"visitor",slot,generation,sub},Math.max(1,Math.ceil((expiresAt-Date.now())/1000)+60));
  return json({sub,slot,generation,name:visitorAlias(slot),expiresAt,token});
 }
 if(!validVisitorClaim(claim))return fail("unauthorized",401);
 if(path===C.statusPath&&method==="GET"){
  const [v]=await sql`SELECT expires_at FROM cn_visitor_slots WHERE slot=${claim.slot} AND generation=${claim.generation}::uuid AND expires_at>clock_timestamp()`;
  return v?json({ok:true,expiresAt:Date.parse(v.expires_at)}):fail("visitor_expired",401);
 }
 if(path==="/user/logs"&&method==="POST"){
  const b=await body(req);
  if(!Array.isArray(b.events)||b.events.length>CORE.journal.reportBatch)return fail("invalid_events",400);
  const events=b.events.map(e=>sanitize(e));if(events.some(e=>!e))return fail("invalid_event",400);
  const [result]=await sql`SELECT cn_visitor_log(${claim.slot},${claim.generation}::uuid,clock_timestamp(),${JSON.stringify(events)}::jsonb) AS accepted`;
  return result?.accepted?json({accepted:events.map(e=>e.id)}):fail("visitor_expired",401);
 }
 return fail("visitor_forbidden",403);
}
