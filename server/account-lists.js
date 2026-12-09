import {CORE} from "../linkcore.js";
const C=CORE.adminLogs;
const json=(v,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error,status=400)=>json({error},status);
export async function accountAccess(sql,owner){
 const [r]=await sql`SELECT member_since IS NOT NULL AS member,blacklisted_at IS NOT NULL AS blocked FROM cn_users WHERE id=${owner}`;
 return {member:r?.member===true,blocked:r?.blocked===true};
}
export async function accountLists(req,sql){
 const p=new URL(req.url),method=req.method;
 if(method==="GET"){
  const list=p.searchParams.get("list")||"members",q=(p.searchParams.get("q")||"").slice(0,C.queryMax),cursor=p.searchParams.get("cursor")||"";
  if(!["members","blocked","all"].includes(list)||cursor.length>256)return fail("invalid_query");
  const rows=await sql`SELECT id,name,registered_at,registration_source,member_since,blacklisted_at FROM cn_users WHERE id>${cursor} AND (${list}='all' OR (${list}='members' AND member_since IS NOT NULL) OR (${list}='blocked' AND blacklisted_at IS NOT NULL)) AND (${q}='' OR strpos(lower(name),lower(${q}))>0 OR strpos(lower(id),lower(${q}))>0) ORDER BY id LIMIT ${C.userPageSize+1}`;
  const [total]=await sql`SELECT count(*)::int AS users,count(*) FILTER(WHERE member_since IS NOT NULL)::int AS members,count(*) FILTER(WHERE blacklisted_at IS NOT NULL)::int AS blocked,coalesce(sum(request_count),0)::text AS requests,(SELECT count(*)::double precision/60 FROM cn_requests WHERE ts>=now()-interval '1 minute') AS rps FROM cn_users`;
  return json({rows:rows.slice(0,C.userPageSize),cursor:rows.length>C.userPageSize?rows[C.userPageSize-1].id:null,total});
 }
 if(method!=="PUT")return fail("method_not_allowed",405);
 const raw=await req.text();if(raw.length>4096)return fail("too_large",413);
 let b;try{b=JSON.parse(raw)}catch{return fail("invalid_json")}
 if(!b||typeof b.id!=="string"||!b.id||b.id.length>256||!["members","blocked"].includes(b.list)||typeof b.enabled!=="boolean")return fail("invalid_account_list");
 const rows=await sql`WITH changed AS (
 UPDATE cn_users SET member_since=CASE WHEN ${b.list}='members' THEN CASE WHEN ${b.enabled} THEN coalesce(member_since,clock_timestamp()) ELSE NULL END ELSE member_since END,
 blacklisted_at=CASE WHEN ${b.list}='blocked' THEN CASE WHEN ${b.enabled} THEN coalesce(blacklisted_at,clock_timestamp()) ELSE NULL END ELSE blacklisted_at END
 WHERE id=${b.id} RETURNING id
 ) INSERT INTO cn_account_list_audit(owner,list,enabled) SELECT id,${b.list},${b.enabled} FROM changed RETURNING owner`;
 return rows.length?json({ok:true}):fail("not_found",404);
}
