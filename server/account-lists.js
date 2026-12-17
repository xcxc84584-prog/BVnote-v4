import {CORE} from "../linkcore.js";
const C=CORE.adminLogs;
const json=(v,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error,status=400)=>json({error},status);
export async function accountAccess(sql,owner){
 const [r]=await sql`SELECT (to_jsonb(u)->>'member_since') IS NOT NULL AS member,(to_jsonb(u)->>'developer_since') IS NOT NULL AS developer,(to_jsonb(u)->>'blacklisted_at') IS NOT NULL AS blocked FROM cn_users u WHERE id=${owner}`;
 return {member:r?.member===true,developer:r?.developer===true,blocked:r?.blocked===true};
}
// Memoize only within a single request; no stale authorization across requests.
export function requestAccountAccess(sql){
 const reads=new Map();
 return owner=>{
  if(!reads.has(owner))reads.set(owner,accountAccess(sql,owner));
  return reads.get(owner);
 };
}
export async function accountLists(req,sql){
 const p=new URL(req.url),method=req.method;
 if(method==="GET"){
  const list=p.searchParams.get("list")||"all",q=(p.searchParams.get("q")||"").slice(0,C.queryMax),cursor=p.searchParams.get("cursor")||"";
  if(!C.accountFilters.includes(list)||cursor.length>C.accountIdMax)return fail("invalid_query");
  const rows=await sql`SELECT id,name,registered_at,registration_source,member_since,developer_since,blacklisted_at FROM cn_users WHERE id>${cursor} AND (${list}='all' OR (${list}='members' AND member_since IS NOT NULL) OR (${list}='developers' AND developer_since IS NOT NULL) OR (${list}='blocked' AND blacklisted_at IS NOT NULL)) AND (${q}='' OR strpos(lower(name),lower(${q}))>0 OR strpos(lower(id),lower(${q}))>0) ORDER BY id LIMIT ${C.userPageSize+1}`;
  const [total]=await sql`SELECT count(*)::int AS users,count(*) FILTER(WHERE member_since IS NOT NULL)::int AS members,count(*) FILTER(WHERE developer_since IS NOT NULL)::int AS developers,count(*) FILTER(WHERE blacklisted_at IS NOT NULL)::int AS blocked,coalesce(sum(request_count),0)::text AS requests,(SELECT count(*)::double precision/60 FROM cn_requests WHERE ts>=now()-interval '1 minute') AS rps FROM cn_users`;
  return json({rows:rows.slice(0,C.userPageSize),cursor:rows.length>C.userPageSize?rows[C.userPageSize-1].id:null,total});
 }
 if(method!=="PUT")return fail("method_not_allowed",405);
 const raw=await req.text();if(raw.length>4096)return fail("too_large",413);
 let b;try{b=JSON.parse(raw)}catch{return fail("invalid_json")}
 if(!b||typeof b.id!=="string"||!b.id||b.id.length>C.accountIdMax||!C.accountLists.includes(b.list)||typeof b.enabled!=="boolean")return fail("invalid_account_list");
 const rows=await sql`WITH changed AS (
 UPDATE cn_users SET member_since=CASE WHEN ${b.list}='members' THEN CASE WHEN ${b.enabled} THEN coalesce(member_since,clock_timestamp()) ELSE NULL END ELSE member_since END,
 developer_since=CASE WHEN ${b.list}='developers' THEN CASE WHEN ${b.enabled} THEN coalesce(developer_since,clock_timestamp()) ELSE NULL END ELSE developer_since END,
 blacklisted_at=CASE WHEN ${b.list}='blocked' THEN CASE WHEN ${b.enabled} THEN coalesce(blacklisted_at,clock_timestamp()) ELSE NULL END ELSE blacklisted_at END
 WHERE id=${b.id} AND registration_source<>'visitor' RETURNING id,name,registered_at,registration_source,member_since,developer_since,blacklisted_at
 ), audit AS (INSERT INTO cn_account_list_audit(owner,list,enabled) SELECT id,${b.list},${b.enabled} FROM changed RETURNING owner)
 SELECT changed.* FROM changed JOIN audit ON audit.owner=changed.id`;
 return rows.length?json({ok:true,row:rows[0]}):fail("not_found",404);
}
