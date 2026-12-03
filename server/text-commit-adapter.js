import {CORE} from "../linkcore.js";
import {handleAgentStorage,encode64} from "./agent-storage.js";
import {openCloudFilesystem} from "../cloud-filesystem.js";
import {readJsonFile,writeStorageFile} from "../storage-json.js";
const R=CORE.repositories,W=CORE.workspace;
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const pathOK=v=>typeof v==="string"&&v.split("/").length<=CORE.agentAPI.maxDepth&&v.split("/").every(x=>x.startsWith("repo_")&&uuid(x.slice(5)));
export function createTextCommitAdapter(req,env,sql,c,opts){
 // Initial materializer supports new text messages only. Other mutations fail closed
 // until version reconciliation and entity-specific adapters are implemented.
 function supports(cmd){const r=cmd?.payload;if(cmd.kind==="attachments")return cmd.channel==="data"&&cmd.action==="create"&&cmd.baseVersion===null&&pathOK(cmd.container)&&uuid(cmd.id)&&typeof r?.fileId==="string"&&typeof r.version==="string"&&Number.isSafeInteger(r.size)&&r.size>=0&&r.size<=CORE.agentAPI.transferMaxBytes;return cmd.kind==="messages"&&cmd.action==="create"&&cmd.baseVersion===null&&pathOK(cmd.container)&&uuid(cmd.id)&&r?.id===cmd.id&&r.schema===W.schema&&(r.kind===W.kinds.text&&typeof r.text==="string"||r.kind===W.kinds.file&&typeof r.name==="string"&&typeof r.mime==="string"&&Number.isSafeInteger(r.size)&&r.size>=0&&r.size<=CORE.agentAPI.transferMaxBytes&&cmd.dependencies.length>0)&&typeof r.pinned==="boolean"&&typeof r.createdAt==="string"&&Number.isFinite(Date.parse(r.createdAt))&&Object.keys(r).every(k=>["id","schema","kind","text","name","mime","size","pinned","createdAt"].includes(k))&&new TextEncoder().encode(JSON.stringify(r)).length<=CORE.agentAPI.maxFileBytes}
 async function materialize(cmd,recover=false){const request=async(op,body)=>{const url=new URL(req.url);url.pathname=CORE.storageProvider.cloud.basePath+"/"+op;const res=await handleAgentStorage(new Request(url,{method:"POST",body:JSON.stringify(body)}),env,sql,c,{...opts,repositoryOwner:true});const data=await res.json();if(!res.ok||!data.ok)throw new DOMException(data.error||"cloud_failed",data.error==="not_found"?"NotFoundError":"InvalidStateError");return data};
  const fs=await openCloudFilesystem({owner:c.sub,rootId:c.folder,request});try{let dir=fs.root;const root=await readJsonFile(await dir.getFileHandle(CORE.storage.manifest));if(root.owner!==c.sub||root.schema!==CORE.schema)throw Error("mismatch");
   for(const id of cmd.container.split("/")){dir=await (await dir.getDirectoryHandle(R.directory)).getDirectoryHandle(id);const meta=await readJsonFile(await dir.getFileHandle(R.manifest));if(meta.id!==id||meta.owner!==c.sub||meta.schema!==R.schema)throw Error("mismatch")}
   if(cmd.kind==="attachments"){const handle=await (await dir.getDirectoryHandle(R.files)).getFileHandle(cmd.id),m=await request("metadata",{id:handle.id});if(handle.id!==cmd.payload.fileId||String(m.file?.version)!==cmd.payload.version||Number(m.file?.size)!==cmd.payload.size)throw Error("attachment_conflict");return cmd.payload.version}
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
 return {supports,apply:cmd=>materialize(cmd),reconcile:cmd=>materialize(cmd,true)};
}
