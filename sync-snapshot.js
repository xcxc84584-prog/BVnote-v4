import {CORE} from "./linkcore.js?v=0111";
import {openCloudFilesystem} from "./cloud-filesystem.js?v=0111";
import {readVerifiedManifest} from "./sync-manifest.js?v=0111";
import {validEntry} from "./workspace-index.js?v=0111";
import {readOrderState} from "./repository-order.js?v=0111";
const R=CORE.repositories,W=CORE.workspace,L=CORE.storageProvider.localCommit.maxOperations;
const repoId=id=>typeof id==="string"&&/^repo_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);
const streamKey=(kind,container)=>JSON.stringify([kind,container]);
export const syncStream=streamKey;
const decode=s=>new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(atob(s),x=>x.charCodeAt(0)));
export function createCloudSnapshotScanner({descriptor,request,store,record=()=>{}}){
 async function read(handle){const data=await request("read",{id:handle.id});if(data?.file?.id!==handle.id||data.file.name!==handle.name||data.file.version==null||typeof data.content!=="string")throw Error("invalid_remote_snapshot");const value=JSON.parse(decode(data.content));if(!value||typeof value!=="object"||Array.isArray(value))throw Error("invalid_remote_snapshot");return {value,version:String(data.file.version),remoteFileId:handle.id}}
 async function directory(base,name){try{return await base.getDirectoryHandle(name)}catch(e){if(e.name==="NotFoundError")return null;throw e}}
 return async function* scan(stream,{signal,full=true,onProgress=()=>{}}={}){
  const [kind,container]=JSON.parse(stream);if(!["messages","repositories","orders"].includes(kind)||typeof container!=="string"||stream!==streamKey(kind,container)||container.split("/").filter(Boolean).some(id=>!repoId(id))||container!==container.split("/").filter(Boolean).join("/")||kind==="messages"&&!container)throw Error("invalid_sync_stream");
  signal?.throwIfAborted();const fs=await openCloudFilesystem({owner:descriptor.owner,rootId:descriptor.rootId,request,cacheReads:true});
  try{let base=fs.root;const manifest=await readVerifiedManifest(request,await base.getFileHandle(CORE.storage.manifest));if(manifest.owner!==descriptor.owner||manifest.schema!==CORE.schema)throw Error("mismatch");
   for(const id of container?container.split("/"):[]){signal?.throwIfAborted();base=await (await base.getDirectoryHandle(R.directory)).getDirectoryHandle(id);const m=await readVerifiedManifest(request,await base.getFileHandle(R.manifest));if(m.id!==id||m.owner!==descriptor.owner||m.schema!==R.schema)throw Error("mismatch")}
   const dir=await directory(base,kind==="messages"?W.entries:R.directory),seen=new Set();let page=[],reused=0,downloaded=0;const started=performance.now(),localRows=await store.list(descriptor,kind,container,{includeDeleted:true}),known=new Map(localRows.map(row=>[row.id,row]));
   const publish=()=>{try{onProgress({reused,downloaded,seen:seen.size})}catch{}};
   async function snapshotFor(id,handle){const row=known.get(id);if(!full&&row&&!row.baseDeleted&&!row.deleted&&row.baseValue!=null&&row.remoteFileId===handle.id&&typeof handle.listedVersion==="string"&&row.baseVersion===handle.listedVersion){reused++;return null}const snapshot=await read(handle);downloaded++;return snapshot}
   if(kind==="orders"){if(!dir)return;const state=await readOrderState(dir,descriptor.owner);if(state.damaged)throw Error("damaged_order");const handle=await dir.getFileHandle(R.order),snapshot=await read(handle);if(snapshot.value.owner!==descriptor.owner||snapshot.value.revision!==state.revision||state.pending!==0)throw Error("order_requires_full_reconciliation");yield [{kind,container,id:R.order,value:state.order,version:snapshot.version,deleted:false}];return}
   if(dir)for await(const [name,h] of dir.entries()){signal?.throwIfAborted();let id,snapshot;
    if(kind==="repositories"){if(h.kind!=="directory"||!repoId(name))continue;id=name;snapshot=await snapshotFor(id,await h.getFileHandle(R.manifest));if(snapshot){const v=snapshot.value;if(v.id!==id||v.owner!==descriptor.owner||v.schema!==R.schema)throw Error("invalid_repository_manifest")}}
    else{if(h.kind!=="file"||!name.endsWith(".json"))continue;id=name.slice(0,-5);snapshot=await snapshotFor(id,h);if(snapshot&&!validEntry(snapshot.value,name))throw Error("invalid_workspace_manifest")}
    if(seen.has(id))throw Error("duplicate_remote_entity");seen.add(id);publish();if(snapshot)page.push({kind,container,id,...snapshot,deleted:false});if(page.length===L){yield page;page=[]}
   }
   // Only infer absence after a successful complete listing and an independent fresh name lookup.
   for(const row of localRows){signal?.throwIfAborted();if(seen.has(row.id)||row.baseDeleted||row.deleted&&!row.pending)continue;
    if(dir){dir.ctx?.invalidateCaches();try{await (kind==="repositories"?dir.getDirectoryHandle(row.id):dir.getFileHandle(row.id+".json"));throw Error("remote_snapshot_changed")}catch(e){if(e.name!=="NotFoundError")throw e}}
    else {base.ctx?.invalidateCaches();if(await directory(base,kind==="messages"?W.entries:R.directory))throw Error("remote_snapshot_changed")}
    page.push({kind,container,id:row.id,value:null,version:null,deleted:true});if(page.length===L){yield page;page=[]}
   }
   if(page.length)yield page;publish();try{record("storage","tsac_snapshot_scan",{ok:true,count:seen.size,reused,downloaded,durationMs:Math.round(performance.now()-started)})}catch{}
  }finally{fs.dispose()}
 }
}
