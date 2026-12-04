import {CORE} from "../linkcore.js";
import {handleAgentStorage,idOK} from "./agent-storage.js";
import {accessToken} from "./drive-oauth.js";
import {isMessageRole} from "../message-role.js";
const R=CORE.repositories,W=CORE.workspace;
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const pathOK=v=>typeof v==="string"&&v.split("/").length<=CORE.agentAPI.maxDepth&&v.split("/").every(x=>x.startsWith("repo_")&&uuid(x.slice(5)));
export function createTextCommitAdapter(req,env,sql,c,opts={}){
 let access;const refresh=(env,sql,owner)=>{if(owner!==c.sub)throw Error("unauthorized");return access??=Promise.resolve().then(()=>(opts.refresh??accessToken)(env,sql,owner))};
 async function request(op,body,extra={}){const url=new URL(req.url);url.pathname=CORE.storageProvider.cloud.basePath+"/"+op;const res=await handleAgentStorage(new Request(url,{method:"POST",body:JSON.stringify({...body,chainId:opts.chainId,requestId:crypto.randomUUID()})}),env,sql,c,{...opts,refresh,repositoryOwner:true,...extra});const data=await res.json();if(!res.ok||!data.ok)throw new DOMException(data.error||"server_error",data.error==="not_found"?"NotFoundError":"InvalidStateError");return data}
 async function verifyAttachment(cmd){const {file}=await request("metadata",{id:cmd.payload.fileId},{attachmentProof:cmd});if(file?.id!==cmd.payload.fileId||file.name!==cmd.id||String(file.version)!==cmd.payload.version||Number(file.size)!==cmd.payload.size)throw Error("attachment_conflict");return cmd.payload.version}
 // Initial materializer supports new text messages only. Other mutations fail closed
 // until version reconciliation and entity-specific adapters are implemented.
 function supports(cmd){const r=cmd?.payload;if(cmd.kind==="attachments")return cmd.channel==="data"&&cmd.action==="create"&&cmd.baseVersion===null&&pathOK(cmd.container)&&uuid(cmd.id)&&idOK(r?.fileId)&&typeof r.version==="string"&&!!r.version&&Number.isSafeInteger(r.size)&&r.size>=0&&r.size<=CORE.agentAPI.transferMaxBytes;return cmd.kind==="messages"&&cmd.action==="create"&&cmd.baseVersion===null&&pathOK(cmd.container)&&uuid(cmd.id)&&r?.id===cmd.id&&r.schema===W.schema&&(r.kind===W.kinds.text&&typeof r.text==="string"||r.kind===W.kinds.file&&typeof r.name==="string"&&typeof r.mime==="string"&&Number.isSafeInteger(r.size)&&r.size>=0&&r.size<=CORE.agentAPI.transferMaxBytes&&cmd.dependencies.length>0)&&typeof r.pinned==="boolean"&&typeof r.createdAt==="string"&&Number.isFinite(Date.parse(r.createdAt))&&Object.keys(r).every(k=>["id","schema","kind","text","name","mime","size","pinned","createdAt","role"].includes(k))&&(r.role===undefined||isMessageRole(r.role))&&new TextEncoder().encode(JSON.stringify(r)).length<=CORE.agentAPI.maxFileBytes}
 async function materialize(cmd,recover=false){if(cmd.kind==="attachments")return verifyAttachment(cmd);
  const proof=cmd.payload.kind===W.kinds.file?await opts.receipts?.attachmentDependency(cmd.dependencies,cmd.container,cmd.id):null;
  if(cmd.payload.kind===W.kinds.file&&!proof)throw Error("attachment_conflict");
  const {file}=await request("metadata",{},{messageCommit:{cmd,recover,proof}});if(file?.name!==cmd.id+".json"||file.version==null)throw Error("message_verification_failed");return String(file.version)
 }
 return {supports,apply:cmd=>materialize(cmd),reconcile:cmd=>materialize(cmd,true),reconcileAttachment:verifyAttachment,reconcileMessage:cmd=>materialize(cmd,true)};
}
