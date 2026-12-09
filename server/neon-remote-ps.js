import {CORE} from "../linkcore.js";
import {REMOTE_AGENT as C,validRemoteId,parseRemoteMessage} from "../remote-agent-protocol.js";
import {hasFullPowerShellGrant} from "../agent-permission-policy.js";
import {checkNeonGrant} from "./neon-agent-grants.js";
import {handleNeonStorage} from "./neon-storage.js";
const A=CORE.agentAPI,P=A.pluginMCP;
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error,status=400)=>json({error},status);
const validRecord=row=>row&&validRemoteId(row.id)&&typeof row.agentName==="string"&&row.agentName.length<=100&&row.psRecord?.id===row.id&&row.psRecord.type==="powershell"&&["completed","failed","cancelled","revoked","timeout","output_limit","interrupted"].includes(row.psRecord.state)&&Number.isSafeInteger(row.psRecord.submitted??row.psRecord.started)&&Number.isFinite(row.psRecord.ended)&&Array.isArray(row.psRecord.streams)&&typeof row.psRecord.command==="string";
const encode=s=>{const bytes=new TextEncoder().encode(s);let raw="";for(const b of bytes)raw+=String.fromCharCode(b);return btoa(raw)};
export async function routeNeonRemotePS({body:b,claims,sql,target}){
 if(claims.provider!=="neon"||claims.role!=="plugin_mcp"||!["read","write",P.executePermission].every(p=>claims.permissions?.includes(p))||!await checkNeonGrant(sql,claims))return fail("forbidden",403);
 const name=b.operation,chatId=b.chatId,args=b.arguments??{};
 const allowed={ps_status:[],ps_execute:["command","parallel","cwd","session"],ps_session_list:[],ps_session_close:["session"],ps_history:["offset","limit"],ps_task_status:["id"],ps_task_output:["id","offset"],ps_cancel:["id"]};
 if(!Object.hasOwn(allowed,name)||!validRemoteId(chatId)||!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).some(k=>!allowed[name].includes(k)))return fail("invalid_arguments");
 if(name==="ps_execute"&&(b.confirm!==true||typeof args.command!=="string"||!args.command.trim()))return fail("confirmation_required",409);
 if(name==="ps_execute"&&new TextEncoder().encode(args.command).length>C.maxMessageBytes/2)return fail("too_large",413);
 const [chat]=await sql`SELECT e.id,e.name FROM cn_neon_entries e JOIN cn_neon_entries p ON p.owner=e.owner AND p.id=e.parent_id WHERE e.owner=${claims.sub} AND e.id=${chatId}::uuid AND e.is_dir AND e.name ~ '^repo_[a-f0-9-]{36}$' AND p.name=${CORE.repositories.directory} AND EXISTS(SELECT 1 FROM cn_neon_entries f WHERE f.owner=e.owner AND f.parent_id=e.id AND f.name=${CORE.repositories.manifest} AND NOT f.is_dir)`;
 if(!chat)return fail("invalid_repository",404);
 const [policy]=await sql`SELECT policy FROM cn_agent_permission_policies WHERE owner=${claims.sub} AND scope='root'`;
 if(!hasFullPowerShellGrant(policy?.policy))return fail("full_permission_required",403);
 const actor="neon:"+JSON.stringify([claims.sub,claims.folder,chat.name,claims.jti]);
 const send=async(operation,parameters)=>{const task=parseRemoteMessage(JSON.stringify({version:C.version,type:"task",id:crypto.randomUUID(),operation,arguments:{...parameters,ctlActor:actor}}));return target.fetch("https://internal/task",{method:"POST",body:JSON.stringify(task)})};
 const storage=async(op,data)=>{const res=await handleNeonStorage(new Request("https://internal"+CORE.storageProvider.neon.basePath+"/"+op,{method:"POST",body:JSON.stringify(data)}),sql,claims,op);const d=await res.json();if(!res.ok)throw Error(d.error||"storage_failed");return d};
 async function persist(row){
  if(!validRecord(row))throw Error("invalid_ps_record");const data=JSON.stringify(row),content=encode(data),filename=String(row.psRecord.submitted??row.psRecord.started)+"-"+row.id+".json";
  const dirName=CORE.workspace.psLog.directory;let dir=(await storage("list",{parentId:chat.id,name:dirName})).files[0];if(!dir){try{dir=(await storage("mkdir",{parentId:chat.id,name:dirName})).file}catch(e){if(e.message!=="storage_conflict")throw e;dir=(await storage("list",{parentId:chat.id,name:dirName})).files[0]}}
  if(dir?.mimeType!==CORE.agentStorage.folderMime)throw Error("invalid_ps_log_directory");
  let existing=(await storage("list",{parentId:dir.id,name:filename})).files[0];
  if(!existing){try{await storage("create",{parentId:dir.id,name:filename,content});return}catch(e){if(e.message!=="storage_conflict")throw e;existing=(await storage("list",{parentId:dir.id,name:filename})).files[0]}}
  if(!existing||existing.mimeType===CORE.agentStorage.folderMime)throw Error("ps_log_conflict");
  const old=await storage("read",{id:existing.id});if(old.content!==content)throw Error("ps_log_conflict");
 }
 const res=await send(name==="ps_execute"?"ps_execute_full":name,args);const value=await res.json();
 if(!res.ok||!value.ok)return json(value,res.status);
 if(name==="ps_history"||value.value?.ended!=null&&["ps_task_status","ps_cancel","ps_execute","ps_task_output"].includes(name)){
  const saved=[];let error=null;try{for(let i=0;i<2;i++){if(!await checkNeonGrant(sql,claims))throw Error("grant_revoked");const pending=await send("ps_neon_pending",{}),p=await pending.json();if(!pending.ok||!p.ok||!Array.isArray(p.value?.rows))throw Error("ps_log_pending_failed");const row=p.value.rows[0];if(!row)break;await persist(row);const ack=await send("ps_neon_ack",{id:row.id}),a=await ack.json();if(!ack.ok||!a.ok||a.value?.ok!==true)throw Error("ps_log_ack_failed");saved.push(row.id)}}catch(e){error=e.message}
  if(value.value&&typeof value.value==="object"){if(saved.includes(value.value.id))value.value.logState="cloud_saved";value.value.logSync={saved,...(error?{error}:{})}}
 }
 return json(value,res.status);
}
