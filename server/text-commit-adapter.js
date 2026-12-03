import {CORE} from "../linkcore.js";
import {handleAgentStorage,encode64,idOK} from "./agent-storage.js";
import {accessToken} from "./drive-oauth.js";
import {openCloudFilesystem} from "../cloud-filesystem.js";
import {writeStorageFile} from "../storage-json.js";
const R=CORE.repositories,W=CORE.workspace;
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const pathOK=v=>typeof v==="string"&&v.split("/").length<=CORE.agentAPI.maxDepth&&v.split("/").every(x=>x.startsWith("repo_")&&uuid(x.slice(5)));
export function createTextCommitAdapter(req,env,sql,c,opts={}){
 let access;const refresh=(env,sql,owner)=>{if(owner!==c.sub)throw Error("unauthorized");return access??=Promise.resolve().then(()=>(opts.refresh??accessToken)(env,sql,owner))};
 async function request(op,body,extra={}){const url=new URL(req.url);url.pathname=CORE.storageProvider.cloud.basePath+"/"+op;const res=await handleAgentStorage(new Request(url,{method:"POST",body:JSON.stringify(body)}),env,sql,c,{...opts,refresh,repositoryOwner:true,...extra});const data=await res.json();if(!res.ok||!data.ok)throw new DOMException(data.error||"server_error",data.error==="not_found"?"NotFoundError":"InvalidStateError");return data}
 async function readManifest(dir,name){const h=await dir.getFileHandle(name),r=await request("read",{id:h.id});if(r.file?.id!==h.id||r.file?.name!==name)throw Error("manifest_mismatch");try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(atob(r.content),x=>x.charCodeAt(0))))}catch{throw Error("invalid_json")}}
 async function verifyAttachment(cmd){const {file}=await request("metadata",{id:cmd.payload.fileId},{attachmentProof:cmd});if(file?.id!==cmd.payload.fileId||file.name!==cmd.id||String(file.version)!==cmd.payload.version||Number(file.size)!==cmd.payload.size)throw Error("attachment_conflict");return cmd.payload.version}
 // Initial materializer supports new text messages only. Other mutations fail closed
 // until version reconciliation and entity-specific adapters are implemented.
 function supports(cmd){const r=cmd?.payload;if(cmd.kind==="attachments")return cmd.channel==="data"&&cmd.action==="create"&&cmd.baseVersion===null&&pathOK(cmd.container)&&uuid(cmd.id)&&idOK(r?.fileId)&&typeof r.version==="string"&&!!r.version&&Number.isSafeInteger(r.size)&&r.size>=0&&r.size<=CORE.agentAPI.transferMaxBytes;return cmd.kind==="messages"&&cmd.action==="create"&&cmd.baseVersion===null&&pathOK(cmd.container)&&uuid(cmd.id)&&r?.id===cmd.id&&r.schema===W.schema&&(r.kind===W.kinds.text&&typeof r.text==="string"||r.kind===W.kinds.file&&typeof r.name==="string"&&typeof r.mime==="string"&&Number.isSafeInteger(r.size)&&r.size>=0&&r.size<=CORE.agentAPI.transferMaxBytes&&cmd.dependencies.length>0)&&typeof r.pinned==="boolean"&&typeof r.createdAt==="string"&&Number.isFinite(Date.parse(r.createdAt))&&Object.keys(r).every(k=>["id","schema","kind","text","name","mime","size","pinned","createdAt"].includes(k))&&new TextEncoder().encode(JSON.stringify(r)).length<=CORE.agentAPI.maxFileBytes}
 async function materialize(cmd,recover=false){if(cmd.kind==="attachments")return verifyAttachment(cmd);
  const fs=await openCloudFilesystem({owner:c.sub,rootId:c.folder,request,cacheReads:true});try{let dir=fs.root;const root=await readManifest(dir,CORE.storage.manifest);if(root.owner!==c.sub||root.schema!==CORE.schema)throw Error("manifest_mismatch");
   for(const id of cmd.container.split("/")){dir=await (await dir.getDirectoryHandle(R.directory)).getDirectoryHandle(id);const meta=await readManifest(dir,R.manifest);if(meta.id!==id||meta.owner!==c.sub||meta.schema!==R.schema)throw Error("manifest_mismatch")}

   if(cmd.payload.kind===W.kinds.file){const h=await (await dir.getDirectoryHandle(R.files)).getFileHandle(cmd.id),m=await request("metadata",{id:h.id});const proof=await opts.receipts?.attachmentDependency(cmd.dependencies,cmd.container,cmd.id);if(!proof||proof.remote_file_id!==h.id||proof.version!==String(m.file?.version)||Number(m.file?.size)!==cmd.payload.size)throw Error("attachment_conflict")}
   const entries=await dir.getDirectoryHandle(W.entries,{create:!recover}),name=cmd.id+".json";
   if(recover){const handle=await entries.getFileHandle(name),verified=await request("read",{id:handle.id});return verified.file?.id===handle.id&&verified.file?.name===name&&verified.content===encode64(new TextEncoder().encode(JSON.stringify(cmd.payload)))?String(verified.file.version??""):null}
   // Never overwrite an existing message, even if another client used the same ID.
   try{await entries.getFileHandle(name);throw Error("message_exists")}catch(e){if(e.name!=="NotFoundError")throw e}
   await writeStorageFile(dir,W.indexDirty,"1");
   const content=JSON.stringify(cmd.payload),created=await request("create",{parentId:entries.id,name,content:encode64(new TextEncoder().encode(content))});
   const verified=await request("read",{id:created.file.id});if(verified.file?.id!==created.file.id||verified.file?.name!==name||verified.content!==encode64(new TextEncoder().encode(content)))throw Error("message_verification_failed");
   await writeStorageFile(dir,W.indexDirty,"1");return String(verified.file.version??"")
  }finally{fs.dispose()}
 }
 return {supports,apply:cmd=>materialize(cmd),reconcile:cmd=>materialize(cmd,true),reconcileAttachment:verifyAttachment};
}
