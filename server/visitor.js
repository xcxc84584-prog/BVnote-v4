import {validFeedback} from "./feedback-validation.js";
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
 if(path==="/user/feedback"&&method==="POST"){
  const b=await body(req);if(!validFeedback(b))return fail("invalid_feedback",400);
  return submitVisitorFeedback(sql,claim,b);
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

// Namespace request IDs by immutable generation, not by the reusable visitor slot.
// A duplicate submission in one lifecycle cannot suppress a new lifecycle's mail.
export async function visitorFeedbackId(generation,id){
 const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(generation.toLowerCase()+":"+id.toLowerCase())));
 digest[6]=(digest[6]&15)|128;digest[8]=(digest[8]&63)|128;
 const hex=Array.from(digest.slice(0,16),n=>n.toString(16).padStart(2,"0")).join("");
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
}
async function submitVisitorFeedback(sql,claim,b){
 const owner=visitorAlias(claim.slot),generation=claim.generation.toLowerCase(),id=await visitorFeedbackId(generation,b.id),prefix="visitor.event:"+generation+":",event="visitor.feedback:"+generation+":"+id,feedback=CORE.feedback;
 const bucket=Math.floor(Date.now()/C.rateWindowMs);
 // Lock the exact active lease in the same statement as all writes. No login
 // renewal, Google authentication, member-scoped access or schema change.
 const [result]=await sql`WITH lease AS MATERIALIZED (
  SELECT slot,allocated_at FROM cn_visitor_slots WHERE slot=${claim.slot} AND generation=${generation}::uuid AND expires_at>clock_timestamp() FOR UPDATE
 ), owner_row AS MATERIALIZED (
  SELECT u.id,u.cleared_at,l.allocated_at FROM cn_users u CROSS JOIN lease l WHERE u.id=${owner} AND u.registration_source='visitor' FOR UPDATE OF u
 ), rate AS (
  INSERT INTO cn_admin_attempts(key,bucket,attempts) SELECT ${"visitor-feedback:"+generation},${bucket},1 FROM owner_row
  ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN cn_admin_attempts.bucket=excluded.bucket THEN cn_admin_attempts.attempts+1 ELSE 1 END,bucket=excluded.bucket RETURNING attempts
 ), receipt AS (
  INSERT INTO cn_feedback_receipts(owner,id) SELECT id,${id}::uuid FROM owner_row WHERE (SELECT attempts FROM rate)<=${C.rateMax} ON CONFLICT DO NOTHING RETURNING owner,id
 ), fresh AS (
  INSERT INTO cn_feedback(owner,id,rating,subject,content,state) SELECT owner,id,${b.rating},${b.subject.trim()},${b.content.trim()},${feedback.mail.defaultState} FROM receipt RETURNING owner,id,sequence,rating,created_at
 ), latest AS (
  INSERT INTO cn_feedback_latest(owner,id,sequence,rating,created_at) SELECT owner,id,sequence,rating,created_at FROM fresh ON CONFLICT(owner) DO UPDATE SET id=excluded.id,sequence=excluded.sequence,rating=excluded.rating,created_at=excluded.created_at WHERE cn_feedback_latest.sequence<excluded.sequence
 ), audit AS (
  INSERT INTO cn_logs(owner,id,ts,kind,event,ok) SELECT owner,gen_random_uuid(),created_at,'session',${event},true FROM fresh RETURNING owner,id,ts,event
 ), candidates AS (
  SELECT f.owner,f.id AS feedback_id,'log'::text AS source_type,l.id AS source_id,l.ts AS source_ts,jsonb_build_object('id',l.id,'ts',l.ts,'kind',l.kind,'event',l.event,'status',l.status,'duration_ms',l.duration_ms,'ok',l.ok) AS payload
  FROM fresh f JOIN cn_logs l ON l.owner=f.owner JOIN owner_row o ON o.id=f.owner
  WHERE l.ts>o.cleared_at AND l.ts>=o.allocated_at AND l.ts BETWEEN f.created_at-${feedback.backup.windowHours}*interval '1 hour' AND f.created_at AND left(l.event,length(${prefix}::text))=${prefix}
  UNION ALL
  SELECT a.owner,f.id,'log'::text,a.id,a.ts,jsonb_build_object('id',a.id,'ts',a.ts,'kind','session','event',a.event,'ok',true) FROM audit a JOIN fresh f ON f.owner=a.owner
 ), reserved AS (
  INSERT INTO cn_feedback_backup_receipts(owner,source_type,source_id) SELECT owner,source_type,source_id FROM candidates ORDER BY owner,source_type,source_id ON CONFLICT DO NOTHING RETURNING owner,source_type,source_id
 ), snapshots AS (
  INSERT INTO cn_feedback_attachments(owner,feedback_id,source_type,source_id,source_ts,payload) SELECT c.owner,c.feedback_id,c.source_type,c.source_id,c.source_ts,c.payload FROM candidates c JOIN reserved r USING(owner,source_type,source_id)
 ), counted AS (
  INSERT INTO cn_requests(owner) SELECT owner FROM fresh
 ), totals AS (
  UPDATE cn_users SET request_count=request_count+1 WHERE id IN (SELECT owner FROM fresh)
 )
 SELECT EXISTS(SELECT 1 FROM owner_row) AS active,coalesce((SELECT attempts FROM rate),0) AS attempts,
 EXISTS(SELECT 1 FROM fresh) OR EXISTS(SELECT 1 FROM cn_feedback_receipts WHERE owner=${owner} AND id=${id}::uuid) AS accepted`;
 if(!result?.active)return fail("visitor_expired",401);
 if(result.accepted)return json({ok:true});
 if(Number(result.attempts)>C.rateMax)return fail("rate_limit",429);
 return fail("feedback_failed",503);
}
