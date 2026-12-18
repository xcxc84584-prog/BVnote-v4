// Remote MCP sees published Pro revisions only. Never expose browser write/stage routes.
import {workspaceFor,boundedJSON} from "./server.js";
import {uuid,plain,MAX_PAGE} from "./contract.js";
const AUD="cluster-note:pro-mcp:v1";
const reply=(v,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"no-store"}});
const fields={id:{type:"string"},cursor:{type:"string"},revision:{type:"integer"},part:{type:"integer"}};
const tools=[
 {name:"pro_list",description:"List one page of published files/directories within the explicitly granted Pro directory. Omit id to list grant root.",inputSchema:{type:"object",properties:{id:fields.id,cursor:fields.cursor},additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:"pro_read_chunk",description:"Read a single base64 chunk of the selected published file revision. Use pro_list for current revision and byte count.",inputSchema:{type:"object",properties:{id:fields.id,revision:fields.revision,part:fields.part},required:["id","revision","part"],additionalProperties:false},annotations:{readOnlyHint:true}}
];
export async function handleProAgent(req,{principal,sql,sign}){
 const path=new URL(req.url).pathname;
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
 let b;try{b=await boundedJSON(req)}catch{return reply({error:"invalid_body"},400)}
 if(!plain(b))return reply({error:"invalid_body"},400);
 const owner=principal.sub,workspace=await workspaceFor(owner);
 const run=async queries=>(await sql.transaction([sql`SET LOCAL ROLE pro_runtime`,sql`SELECT set_config('pro.owner_id',${owner},true)`,...queries])).slice(2);
 try{
  if(path==="/user/pro-storage/agent-grant"){
   if(principal.role!=="user")return reply({error:"unauthorized"},401);
   if(b.action==="revoke"&&uuid(b.grantId)){
    await run([sql`DELETE FROM pro.agent_read_grants WHERE owner_id=${owner} AND workspace_id=${workspace} AND grant_id=${b.grantId}`]);return reply({ok:true});
   }
   if(b.action==="list"){
    const [grants]=await run([sql`SELECT grant_id,root_id,expires_at FROM pro.agent_read_grants WHERE owner_id=${owner} AND workspace_id=${workspace} AND expires_at>now() ORDER BY expires_at LIMIT 20`]);return reply({grants});
   }
   const seconds=b.seconds??3600;
   if(b.action!=="create"||b.confirm!==true||!uuid(b.root)||!Number.isSafeInteger(seconds)||seconds<60||seconds>86400)return reply({error:"invalid_grant"},400);
   const grantId=crypto.randomUUID();
   const results=await run([
    sql`SELECT 1 FROM pro.workspaces WHERE owner_id=${owner} AND workspace_id=${workspace} FOR UPDATE`,
    sql`DELETE FROM pro.agent_read_grants WHERE owner_id=${owner} AND workspace_id=${workspace} AND expires_at<=now()`,
    sql`INSERT INTO pro.agent_read_grants(owner_id,workspace_id,grant_id,root_id,expires_at) SELECT ${owner},${workspace},${grantId},n.node_id,now()+${seconds}::integer*interval '1 second' FROM pro.nodes n WHERE n.owner_id=${owner} AND n.workspace_id=${workspace} AND n.node_id=${b.root} AND NOT n.deleted AND n.metadata->>'fsType'='directory' AND (SELECT count(*) FROM pro.agent_read_grants WHERE owner_id=${owner} AND workspace_id=${workspace})<20 RETURNING grant_id`
   ]);
   if(!results[2]?.length)return reply({error:"scope_unavailable"},409);
   return reply({grantId,root:b.root,expiresIn:seconds,token:await sign({role:"pro_agent",sub:owner,jti:grantId,root:b.root,aud:AUD},seconds)});
  }
  if(path!=="/mcp/pro"||principal.role!=="pro_agent"||principal.aud!==AUD||!uuid(principal.jti)||!uuid(principal.root))return reply({error:"unauthorized"},401);
  const grant=principal.jti,root=principal.root;
  const id=b.id??null,rpc=result=>reply({jsonrpc:"2.0",id,result});
  if(b.jsonrpc!=="2.0"||typeof b.method!=="string")return reply({jsonrpc:"2.0",id,error:{code:-32600,message:"Invalid Request"}});
  // Recheck current grant even for catalog discovery; data query repeats the test atomically.
  const [valid]=await run([sql`SELECT pro.agent_can_read(${owner},${workspace},${grant},${root}) AS allowed`]);
  if(!valid[0]?.allowed)return reply({error:"grant_revoked"},401);
  if(!Object.hasOwn(b,"id"))return new Response(null,{status:202});
  if(b.method==="initialize")return rpc({protocolVersion:"2025-11-25",capabilities:{tools:{}},serverInfo:{name:"Cluster Note Pro",version:"1"}});
  if(b.method==="ping")return rpc({});
  if(b.method==="tools/list")return rpc({tools});
  if(b.method!=="tools/call")return reply({jsonrpc:"2.0",id,error:{code:-32601,message:"Method not found"}});
  const name=b.params?.name,a=b.params?.arguments??{};
  const result=(data,isError=false)=>rpc({content:[{type:"text",text:JSON.stringify(data)}],structuredContent:data,isError});
  if(!plain(a))return result({error:"invalid_arguments"},true);
  if(name==="pro_list"){
   const parent=a.id??root,cursor=a.cursor??null;
   if(Object.keys(a).some(k=>!["id","cursor"].includes(k))||!uuid(parent)||(cursor!==null&&!uuid(cursor)))return result({error:"invalid_arguments"},true);
   const [rows]=await run([sql`SELECT n.node_id AS id,n.name,n.metadata->>'fsType' AS kind,n.revision,n.metadata->'file' AS file FROM pro.nodes n WHERE n.owner_id=${owner} AND n.workspace_id=${workspace} AND n.parent_id=${parent} AND NOT n.deleted AND n.metadata->>'fsType' IN ('file','directory') AND pro.agent_can_read(${owner},${workspace},${grant},${parent}) AND EXISTS(SELECT 1 FROM pro.nodes p WHERE p.owner_id=${owner} AND p.workspace_id=${workspace} AND p.node_id=${parent} AND p.metadata->>'fsType'='directory') AND (${cursor}::uuid IS NULL OR n.node_id>${cursor}::uuid) ORDER BY n.node_id LIMIT ${MAX_PAGE+1}`]);
   const nodes=rows.slice(0,MAX_PAGE).map(n=>({id:n.id,name:n.name,kind:n.kind,revision:Number(n.revision),file:n.file?{revision:n.file.revision,bytes:n.file.bytes,count:n.file.count,hash:n.file.hash,mime:n.file.mime}:null}));
   return result({nodes,cursor:rows.length>MAX_PAGE?nodes.at(-1).id:null,source:"published"});
  }
  if(name==="pro_read_chunk"){
   if(Object.keys(a).some(k=>!["id","revision","part"].includes(k))||!uuid(a.id)||!Number.isSafeInteger(a.revision)||a.revision<1||!Number.isInteger(a.part)||a.part<0||a.part>255)return result({error:"invalid_arguments"},true);
   const [rows]=await run([sql`SELECT replace(encode(c.payload,'base64'),chr(10),'') AS content,c.checksum AS hash FROM pro.chunks c JOIN pro.objects o ON (o.owner_id,o.workspace_id,o.object_id,o.revision)=(c.owner_id,c.workspace_id,c.object_id,c.revision) WHERE c.owner_id=${owner} AND c.workspace_id=${workspace} AND c.object_id=${a.id} AND c.revision=${a.revision} AND c.chunk_no=${a.part} AND pro.agent_can_read(${owner},${workspace},${grant},o.node_id)`]);
   return rows.length?result(rows[0]):result({error:"not_found_or_forbidden"},true);
  }
  return result({error:"unsupported_operation"},true);
 }catch{return reply({error:"pro_agent_unavailable"},503)}
}
