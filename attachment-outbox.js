import {CORE} from "./linkcore.js?v=0085";
import {checkSyncCancel} from "./sync-cancel.js?v=0085";
import {openCloudFilesystem} from "./cloud-filesystem.js?v=0085";
import {readVerifiedManifest} from "./sync-manifest.js?v=0085";
const A=CORE.agentAPI,R=CORE.repositories,W=CORE.workspace;
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
async function encode(blob){const data=new Uint8Array(await blob.arrayBuffer());let s="";for(let i=0;i<data.length;i+=8192)s+=String.fromCharCode(...data.subarray(i,i+8192));return btoa(s)}
const blocked=reason=>Object.assign(Error(reason),{attachmentBlocked:true});
export function createAttachmentOutbox({descriptor,store,request,record=()=>{},signal}){
 const log=(event,detail)=>{try{record("storage",event,detail)}catch{}};
 async function prepare(batch,cmd,{shouldStop}={}){const start=performance.now();let ok=false,offset=0,fs;
  try{checkSyncCancel(shouldStop);const blob=cmd.payload;if(cmd.kind!=="attachments"||cmd.action!=="create"||cmd.baseVersion!==null||!(blob instanceof Blob)||blob.size>A.transferMaxBytes||!uuid(cmd.id)||typeof cmd.container!=="string"||!cmd.container.split("/").every(x=>x.startsWith("repo_")&&uuid(x.slice(5))))throw blocked("unsupported_attachment");
   signal?.throwIfAborted();fs=await openCloudFilesystem({owner:descriptor.owner,rootId:descriptor.rootId,request,cacheReads:true});let dir=fs.root;
   const root=await readVerifiedManifest(request,await dir.getFileHandle(CORE.storage.manifest));if(root.owner!==descriptor.owner||root.schema!==CORE.schema)throw blocked("mismatch");
   for(const id of cmd.container.split("/")){signal?.throwIfAborted();dir=await (await dir.getDirectoryHandle(R.directory)).getDirectoryHandle(id);const m=await readVerifiedManifest(request,await dir.getFileHandle(R.manifest));if(m.owner!==descriptor.owner||m.id!==id||m.schema!==R.schema)throw blocked("mismatch")}
   const files=await dir.getDirectoryHandle(R.files,{create:true});signal?.throwIfAborted();
   let state=await store.transfer(descriptor,cmd.operationId);
   const save=async patch=>{state={...state,...patch,total:blob.size,parentId:files.id};await store.saveTransfer(descriptor,batch.batchId,cmd.operationId,state)};
   if(state&&(state.parentId!==files.id||state.total!==blob.size||state.batchId!==batch.batchId))throw blocked("attachment_context_changed");
   async function find(){files.ctx?.invalidateCaches();try{return await files.getFileHandle(cmd.id)}catch(e){if(e.name==="NotFoundError")return null;throw e}}
   async function verify(handle){const meta=await request("metadata",{id:handle.id});const version=String(meta.file?.version??"");if(!version||meta.file?.name!==cmd.id||Number(meta.file.size)!==blob.size)throw blocked("attachment_conflict");
    if(blob.size===0){const r=await request("read",{id:handle.id});if(r.content!==""||String(r.file?.version)!==version)throw blocked("attachment_conflict")}
    for(let p=0;p<blob.size;p+=A.chunkBytes){signal?.throwIfAborted();checkSyncCancel(shouldStop);const end=Math.min(blob.size,p+A.chunkBytes),r=await request("download_chunk",{id:handle.id,offset:p,length:end-p,version});if(r.id!==handle.id||String(r.version)!==version||r.total!==blob.size||r.offset!==p||r.nextOffset!==end||r.content!==await encode(blob.slice(p,end)))throw blocked("attachment_conflict")}
    const last=await request("metadata",{id:handle.id});if(String(last.file?.version)!==version||Number(last.file?.size)!==blob.size)throw blocked("attachment_conflict");
    await save({phase:"verified",session:null,fileId:handle.id,version,offset:blob.size});return {...cmd,payload:{fileId:handle.id,version,size:blob.size}};
   }
   if(state?.phase==="verified"){const handle=await find();if(!handle||handle.id!==state.fileId)throw blocked("attachment_conflict");const meta=await request("metadata",{id:handle.id});if(String(meta.file?.version)!==state.version||Number(meta.file?.size)!==blob.size)throw blocked("attachment_conflict");ok=true;return {...cmd,payload:{fileId:state.fileId,version:state.version,size:blob.size}}}
   const existing=await find();if(existing){if(!state)throw blocked("attachment_conflict");const wire=await verify(existing);ok=true;return wire}
   if(!state){checkSyncCancel(shouldStop);await save({phase:"starting",offset:0,session:null});if(blob.size===0){await request("create",{parentId:files.id,name:cmd.id,content:""});const handle=await find();if(!handle)throw blocked("attachment_uncertain");const wire=await verify(handle);ok=true;return wire}
    const r=await request("upload_start",{parentId:files.id,name:cmd.id,total:blob.size});if(typeof r.session!=="string"||r.total!==blob.size||r.nextOffset!==0||r.chunkBytes!==A.chunkBytes)throw blocked("invalid_upload_session");await save({phase:"uploading",session:r.session,offset:0});
   }
   if(!state.session)throw blocked("attachment_uncertain");
   // Always ask the provider for committed offset after a reload or lost response.
   let status;try{status=await request("upload_status",{session:state.session})}catch(e){if(!["upload_expired","upload_expired_or_completed"].includes(e.message))throw e;const handle=await find();if(!handle)throw blocked("attachment_uncertain");const wire=await verify(handle);ok=true;return wire}
   function check(r){if(r.total!==blob.size||!Number.isSafeInteger(r.nextOffset)||r.nextOffset<0||r.nextOffset>blob.size||r.done!==(r.nextOffset===blob.size)||!r.done&&r.nextOffset%A.chunkAlignment!==0)throw blocked("invalid_upload_offset")}
   check(status);offset=status.nextOffset;await save({offset});log("attachment_progress",{operationId:cmd.operationId,bytes:offset,total:blob.size});
   while(offset<blob.size){signal?.throwIfAborted();checkSyncCancel(shouldStop);const end=Math.min(blob.size,offset+A.chunkBytes),r=await request("upload_chunk",{session:state.session,offset,content:await encode(blob.slice(offset,end))});check(r);if(r.nextOffset<=offset||r.nextOffset>end)throw blocked("invalid_upload_offset");offset=r.nextOffset;await save({offset});log("attachment_progress",{operationId:cmd.operationId,bytes:offset,total:blob.size})}
   const handle=await find();if(!handle)throw blocked("attachment_uncertain");const wire=await verify(handle);ok=true;return wire
  }finally{fs?.dispose();log("attachment_transfer",{operationId:cmd.operationId,ok,bytes:offset,durationMs:Math.round(performance.now()-start)})}
 }
 return {prepare};
}
