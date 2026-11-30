import {neon} from "@neondatabase/serverless";
import {CORE} from "../linkcore.js";
const feedback=CORE.feedback;
export function validFeedback(b){return !!b&&typeof b.id==="string"&&uuid.test(b.id)&&Number.isInteger(b.rating)&&b.rating>=feedback.ratingMin&&b.rating<=feedback.ratingMax&&typeof b.subject==="string"&&b.subject.trim().length>0&&b.subject.trim().length<=feedback.subjectMax&&typeof b.content==="string"&&b.content.trim().length>0&&b.content.trim().length<=feedback.contentMax}
const feedbackOffset=p=>Math.min(feedback.maxOffset,Math.max(0,Math.floor(Number(p.searchParams.get("offset"))||0)));
const enc=new TextEncoder(), dec=new TextDecoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const key=env=>{if(typeof env.SESSION_SECRET!=="string"||! /^[A-Za-z0-9+/]{43}=$/.test(env.SESSION_SECRET))throw Error("invalid_session_configuration");return crypto.subtle.importKey("raw",unb64(env.SESSION_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"])};
async function token(env,claims,seconds){const body=b64(enc.encode(JSON.stringify({...claims,exp:Math.floor(Date.now()/1000)+seconds})));return body+"."+b64(await crypto.subtle.sign("HMAC",await key(env),enc.encode(body)))}
async function claims(req,env,role){try{const [body,sig,...rest]=(req.headers.get("Authorization")||"").replace(/^Bearer /,"").split(".");if(rest.length||!await crypto.subtle.verify("HMAC",await key(env),unb64(sig),enc.encode(body)))return null;const c=JSON.parse(dec.decode(unb64(body)));return c.role===role&&c.exp>Date.now()/1000?c:null}catch{return null}}
async function equal(a,b){const x=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(a))),y=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(b)));let v=0;for(let i=0;i<x.length;i++)v|=x[i]^y[i];return v===0}
const json=(v,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"no-store"}});
const fail=(code,status=400)=>json({error:code},status);
async function body(req){const raw=await req.text();if(raw.length>262144)throw Error("too_large");return JSON.parse(raw)}
async function google(access,env){
 const h={Authorization:"Bearer "+access};const info=await fetch("https://oauth2.googleapis.com/tokeninfo?access_token="+encodeURIComponent(access));if(!info.ok)return null;
 const ti=await info.json();if((ti.aud||ti.audience||ti.issued_to)!==env.GOOGLE_CLIENT_ID)return null;
 const r=await fetch("https://openidconnect.googleapis.com/v1/userinfo",{headers:h});if(!r.ok)return null;const u=await r.json();return typeof u.sub==="string"&&u.sub?u:null;
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const allowedKinds=new Set(["ui","session","http","storage","error","usage"]);
export function sanitize(e,now=Date.now()){
 if(!e||!uuid.test(e.id)||!allowedKinds.has(e.kind)||typeof e.event!=="string"||!/^[a-zA-Z0-9_:.-]{1,100}$/.test(e.event))return null;
 const ts=Date.parse(e.ts);if(!Number.isFinite(ts)||ts>now+60000||ts<now-30*86400000)return null;
 return {id:e.id,ts:new Date(ts).toISOString(),kind:e.kind,event:e.event,status:Number.isInteger(e.status)&&e.status>=100&&e.status<=599?e.status:null,duration_ms:e.kind==="usage"&&Number.isInteger(e.durationMs)?Math.max(0,Math.min(60000,e.durationMs)):null,ok:typeof e.ok==="boolean"?e.ok:null};
}
async function cleanup(sql){await sql`DELETE FROM cn_logs WHERE ts < now() - ((SELECT retention_days FROM cn_settings WHERE id=true) * interval '1 day')`;await sql`DELETE FROM cn_requests WHERE ts < now()-interval '2 minutes'`;await sql`DELETE FROM cn_admin_attempts WHERE bucket < floor(extract(epoch from now())/300)-1`}
async function handle(req,env){
 const p=new URL(req.url),path=p.pathname,method=req.method;
 if(path==="/health"&&method==="GET"){const sql=neon(env.DATABASE_URL);const [r]=await sql`SELECT count(*)::int AS tables FROM information_schema.tables WHERE table_schema=current_schema() AND table_name IN ('cn_users','cn_logs','cn_receipts','cn_requests','cn_settings','cn_admin_attempts','cn_feedback','cn_feedback_latest')`;const [s]=await sql`SELECT retention_days FROM cn_settings WHERE id=true`;if(r.tables!==8||!s)return fail("schema_not_ready",503);return json({ok:true,schema:true})}
 const sql=neon(env.DATABASE_URL);
 if(path==="/auth/user"&&method==="POST"){const b=await body(req);if(typeof b.accessToken!=="string"||b.accessToken.length>4096)return fail("invalid_token",401);const u=await google(b.accessToken,env);if(!u)return fail("invalid_token",401);await sql`INSERT INTO cn_users(id,name) VALUES(${u.sub},${String(u.name||u.email||u.sub).slice(0,160)}) ON CONFLICT(id) DO UPDATE SET name=excluded.name`;return json({token:await token(env,{role:"user",sub:u.sub},b.remember===true?2592000:43200),sub:u.sub})}
 if(path==="/auth/admin"&&method==="POST"){const b=await body(req);const bucket=Math.floor(Date.now()/300000);const ip=req.headers.get("CF-Connecting-IP")||"unknown";const k=b64(await crypto.subtle.sign("HMAC",await key(env),enc.encode(ip)));
 const [a]=await sql`INSERT INTO cn_admin_attempts(key,bucket,attempts) VALUES(${k},${bucket},1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN cn_admin_attempts.bucket=excluded.bucket THEN cn_admin_attempts.attempts+1 ELSE 1 END,bucket=excluded.bucket RETURNING attempts`;
 if(a.attempts>10)return fail("rate_limit",429);if(typeof env.ADMIN_PASSWORD!=="string"||env.ADMIN_PASSWORD.length<16||/[\x00-\x1f\x7f]/.test(env.ADMIN_PASSWORD))return fail("server_configuration",503);if(typeof b.password!=="string"||b.password.length>1024||!env.ADMIN_PASSWORD||!await equal(b.password,env.ADMIN_PASSWORD))return fail("invalid_password",401);return json({token:await token(env,{role:"admin"},3600)})}
 if(path.startsWith("/user/")){const c=await claims(req,env,"user");if(!c)return fail("unauthorized",401);
 if(path==="/user/feedback"&&method==="POST"){const b=await body(req);if(!validFeedback(b))return fail("invalid_feedback");await sql`WITH fresh AS (INSERT INTO cn_feedback(owner,id,rating,subject,content) VALUES(${c.sub},${b.id},${b.rating},${b.subject.trim()},${b.content.trim()}) ON CONFLICT(owner,id) DO NOTHING RETURNING owner,id,sequence,rating,created_at), latest AS (INSERT INTO cn_feedback_latest(owner,id,sequence,rating,created_at) SELECT owner,id,sequence,rating,created_at FROM fresh ON CONFLICT(owner) DO UPDATE SET id=excluded.id,sequence=excluded.sequence,rating=excluded.rating,created_at=excluded.created_at WHERE cn_feedback_latest.sequence<excluded.sequence), counted AS (INSERT INTO cn_requests(owner) SELECT owner FROM fresh) UPDATE cn_users SET request_count=request_count+1 WHERE id IN (SELECT owner FROM fresh)`;return json({ok:true})}
 if(path==="/user/logs"&&method==="POST"){const b=await body(req);if(!Array.isArray(b.events)||b.events.length>100)return fail("invalid_events");const events=b.events.map(e=>sanitize(e)).filter(Boolean);if(events.length!==b.events.length)return fail("invalid_event");
 // Atomic receipts, statistics, detail insert and actual server request accounting.
 await sql`WITH input AS (SELECT DISTINCT ON(id) * FROM jsonb_to_recordset(${JSON.stringify(events)}::jsonb) AS x(id uuid,ts timestamptz,kind text,event text,status integer,duration_ms integer,ok boolean) ORDER BY id),
 owner_row AS (SELECT id,cleared_at FROM cn_users WHERE id=${c.sub} FOR UPDATE),
 eligible AS (SELECT i.* FROM input i CROSS JOIN owner_row o WHERE i.ts>o.cleared_at),
 fresh AS (INSERT INTO cn_receipts(owner,id) SELECT ${c.sub},id FROM eligible ON CONFLICT DO NOTHING RETURNING id),
 details AS (INSERT INTO cn_logs(owner,id,ts,kind,event,status,duration_ms,ok) SELECT ${c.sub},i.id,i.ts,i.kind,i.event,i.status,i.duration_ms,i.ok FROM eligible i JOIN fresh f USING(id) WHERE i.ts>=now()-((SELECT retention_days FROM cn_settings WHERE id=true)*interval '1 day')),
 counted AS (INSERT INTO cn_requests(owner) VALUES(${c.sub}))
 UPDATE cn_users SET usage_ms=usage_ms+COALESCE((SELECT sum(i.duration_ms) FROM eligible i JOIN fresh f USING(id)),0),request_count=request_count+1 WHERE id=${c.sub}`;
 return json({accepted:events.map(e=>e.id)})}
 if(path==="/user/logs"&&method==="DELETE"){await sql.transaction([sql`UPDATE cn_users SET cleared_at=now() WHERE id=${c.sub}`,sql`DELETE FROM cn_logs WHERE owner=${c.sub}`]);return json({ok:true})}
 }
 if(path.startsWith("/admin/")){if(!await claims(req,env,"admin"))return fail("unauthorized",401);
 if(path==="/admin/feedback"&&method==="GET"){const offset=feedbackOffset(p);const [summary]=await sql`SELECT avg(rating) AS average,count(*)::int AS count FROM cn_feedback_latest`;const rows=await sql`SELECT f.owner,u.name,f.rating,f.created_at FROM cn_feedback_latest f JOIN cn_users u ON u.id=f.owner ORDER BY f.sequence DESC LIMIT ${feedback.pageSize} OFFSET ${offset}`;return json({...summary,rows})}
 if(path==="/admin/feedback/history"&&method==="GET"){const owner=p.searchParams.get("owner");if(!owner)return fail("invalid_owner");const offset=feedbackOffset(p);const rows=await sql`SELECT id,rating,subject,content,created_at FROM cn_feedback WHERE owner=${owner} ORDER BY sequence DESC LIMIT ${feedback.pageSize} OFFSET ${offset}`;return json({rows})}
 if(path==="/admin/settings"&&method==="GET"){const [s]=await sql`SELECT retention_days FROM cn_settings WHERE id=true`;return json(s)}
 if(path==="/admin/settings"&&method==="PUT"){const b=await body(req);if(!Number.isInteger(b.retention_days)||b.retention_days<1||b.retention_days>365)return fail("invalid_retention");await sql`UPDATE cn_settings SET retention_days=${b.retention_days} WHERE id=true`;await cleanup(sql);return json({ok:true})}
 if(path==="/admin/users"&&method==="GET"){const type=p.searchParams.get("type")||"user",q=(p.searchParams.get("q")||"").slice(0,100),n=Number(q)||0,offset=Math.max(0,Math.min(1000000,Number(p.searchParams.get("offset"))||0));const rows=await sql`WITH rates AS (SELECT owner,count(*)/60.0 AS rps FROM cn_requests WHERE ts>now()-interval '60 seconds' GROUP BY owner)
 SELECT u.id,u.name,u.usage_ms,u.request_count,coalesce(r.rps,0) AS rps FROM cn_users u LEFT JOIN rates r ON r.owner=u.id
 WHERE ${q}='' OR CASE ${type} WHEN 'requests' THEN u.request_count>${n} WHEN 'rps' THEN coalesce(r.rps,0)>${n} WHEN 'log' THEN EXISTS(SELECT 1 FROM cn_logs l WHERE l.owner=u.id AND concat_ws(' ',l.kind,l.event,l.status) ILIKE '%'||${q}||'%') ELSE concat_ws(' ',u.name,u.id) ILIKE '%'||${q}||'%' END ORDER BY u.id LIMIT 100 OFFSET ${offset}`;
 const [total]=await sql`SELECT count(*) AS users,coalesce(sum(request_count),0) AS requests,(SELECT count(*)/60.0 FROM cn_requests WHERE ts>now()-interval '60 seconds') AS rps FROM cn_users`;return json({rows,total})}
 if(path==="/admin/logs"&&method==="GET"){const owner=p.searchParams.get("owner")||"",q=(p.searchParams.get("q")||"").slice(0,100),type=p.searchParams.get("type")||"log",n=Number(q)||0,offset=Math.max(0,Math.min(1000000,Number(p.searchParams.get("offset"))||0));const rows=await sql`SELECT l.*,u.name FROM cn_logs l JOIN cn_users u ON u.id=l.owner WHERE (${owner}='' OR l.owner=${owner}) AND (${q}='' OR CASE ${type} WHEN 'user' THEN concat_ws(' ',u.name,u.id) ILIKE '%'||${q}||'%' WHEN 'requests' THEN u.request_count>${n} WHEN 'rps' THEN (SELECT count(*)/60.0 FROM cn_requests r WHERE r.owner=u.id AND r.ts>now()-interval '60 seconds')>${n} ELSE concat_ws(' ',l.kind,l.event,l.status) ILIKE '%'||${q}||'%' END) ORDER BY l.ts DESC,l.id LIMIT 200 OFFSET ${offset}`;return json({rows})}
 }
 return fail("not_found",404);
}
function report(e){console.error("request failed",{name:e?.name,code:typeof e?.code==="string"&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:"unknown",category:/password authentication failed/i.test(e?.message??"")?"password":/does not exist/i.test(e?.message??"")?"missing_resource":/connection string|invalid url/i.test(e?.message??"")?"connection_format":/fetch|network|timeout/i.test(e?.message??"")?"transport":"other"})}
export default {async fetch(req,env){const origin=req.headers.get("Origin");if(origin&&origin!==env.APP_ORIGIN)return fail("origin",403);let res;try{res=req.method==="OPTIONS"?new Response(null,{status:204}):await handle(req,env)}catch(e){report(e);res=e instanceof SyntaxError?fail("invalid_json",400):e?.message==="too_large"?fail("too_large",413):fail("server_error",500)}const h=new Headers(res.headers);if(origin===env.APP_ORIGIN){h.set("Access-Control-Allow-Origin",origin);h.set("Vary","Origin");h.set("Access-Control-Allow-Methods","GET,POST,PUT,DELETE,OPTIONS");h.set("Access-Control-Allow-Headers","Authorization,Content-Type")}return new Response(res.body,{status:res.status,headers:h})},async scheduled(event,env,ctx){ctx.waitUntil(Promise.resolve().then(()=>cleanup(neon(env.DATABASE_URL))).catch(report))}};
