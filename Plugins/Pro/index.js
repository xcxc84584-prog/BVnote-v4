import {CHUNK_BYTES,MAX_FILE_BYTES,validFile,sha256,encodeChunk,decodeChunk} from "./file-contract.js";
import {openProStorage} from "./storage.js";
import {snapshotPS,uuid} from "./contract.js";
// Only public Linker commands are exposed. Transport and storage can be replaced in tests.
export async function createProPlugin({owner,deviceId,request,storeFactory=openProStorage,notify=()=>{},authorized,delay=1200,maxRetry=30000,events=globalThis.window}){
 if(!authorized()||!uuid(deviceId))throw Error("member_required");
 const init=await request("init",{deviceId});
 if(!authorized()||!uuid(init.workspace))throw Error("member_required");
 const store=await storeFactory({owner,workspace:init.workspace});
 let closed=false,timer=null,running=null,backoff=delay,blocked=false;
 const reads=new Map(),pages=new Map(),valid=()=>!closed&&authorized();
 const ensure=()=>{if(!valid())throw Error("member_required")};
 function status(value){if(valid())notify(value)}
 function schedule(ms=delay){if(!valid()||blocked||timer!==null)return;timer=setTimeout(()=>{timer=null;void sync().catch(()=>{})},ms)}
 async function sync(){
  ensure();if(blocked)return {state:"conflict"};
  if(running)return running;
  running=(async()=>{
   try{
    const operations=await store.batch();ensure();
    if(!operations.length){status({state:"synced",pending:0});return {state:"synced"}}
    status({state:"uploading",done:0,total:operations.length});
    for(const op of operations){
     const file=op.node.metadata?.file;
     if(op.node.deleted||!validFile(file)||file.revision!==op.baseRevision+1)continue;
     const blob=await store.fileRead(op.node.id,file.revision);
     if(!blob)throw Error("pending_file_missing");
     for(let part=0;part<file.count;part++){
      ensure();const chunk=blob.slice(part*CHUNK_BYTES,(part+1)*CHUNK_BYTES);
      const response=await request("stage",{deviceId,operationId:op.operationId,id:op.node.id,revision:file.revision,part,content:await encodeChunk(chunk),hash:await sha256(chunk)});
      if(!response?.ack)throw Error("chunk_receipt_missing");
      status({state:"file_upload",done:part+1,total:file.count});
     }
    }
    const response=await request("push",{deviceId,operations:operations.map(({seq,...op})=>op)});ensure();
    let done=0;
    for(const op of operations){
     const result=response.results?.[done];if(!result)throw Error("missing_receipt");
     await store.settle(op,result);done++;
     if(result.status==="conflict"){blocked=true;status({state:"conflict",done,total:operations.length});return {state:"conflict"}}
     status({state:"uploading",done,total:operations.length});
    }
    backoff=delay;if((await store.batch()).length)schedule();else status({state:"synced",pending:0});
    return {state:"synced"};
   }catch(e){if(valid()){status({state:"retry",reason:"sync_unavailable"});schedule(backoff);backoff=Math.min(maxRetry,backoff*2)}throw e}
  })().finally(()=>{running=null});return running;
 }
 async function read(id,{refresh=false}={}){
  ensure();const cached=await store.read(id);ensure();
  if(cached&&(cached.pending||!refresh))return cached;
  if(reads.has(id))return reads.get(id);
  const task=(async()=>{const result=await request("get",{id});ensure();if(!result.node)return null;return store.mergeRemote(result.node)})().finally(()=>reads.delete(id));
  reads.set(id,task);return task;
 }
 async function list(parent=null,cursor=null,{refresh=false}={}){
  ensure();const key=JSON.stringify([parent,cursor]);const cached=await store.cachedPage(parent,cursor);ensure();
  // Only refresh a visible page on explicit demand or its first access in this session.
  if(!refresh&&cached&&pages.has(key))return {...cached,source:"cache"};
  if(reads.has("page:"+key))return reads.get("page:"+key);
  const task=(async()=>{
   try{const result=await request("list",{parent,cursor});ensure();await store.cachePage(parent,cursor,result);pages.set(key,true);return {...await store.cachedPage(parent,cursor),source:"cloud"}}
   catch(e){ensure();if(cached)return {...cached,source:"stale-cache"};
    // A locally created directory has no unknown remote children until its create is acknowledged.
    const own=parent&&await store.read(parent);
    if(own?.pending&&own.revision===1&&own.metadata?.fsType==="directory"&&!cursor)return {nodes:(await store.localChildren(parent)).filter(n=>!n.deleted),cursor:null,source:"local"};
    throw e}
  })().finally(()=>reads.delete("page:"+key));reads.set("page:"+key,task);return task;
 }
 async function writeFile(node,blob,{expectedRevision,type,scope}){
  ensure();if(!(blob instanceof Blob)||blob.size>MAX_FILE_BYTES)throw Error("file_too_large");
  const file={revision:expectedRevision+1,bytes:blob.size,count:Math.ceil(blob.size/CHUNK_BYTES),hash:await sha256(blob),mime:blob.type,modified:Date.now()};
  ensure();return write({...node,metadata:{...node.metadata,file}},{expectedRevision,type,blob,scope});
 }
 async function readFile(node,{onProgress=()=>{},shouldStop}={}){
  ensure();const file=node.metadata?.file;
  if(!validFile(file)||node.deleted)throw Error("invalid_file");
  const cached=await store.fileRead(node.id,file.revision);
  if(cached){onProgress({bytes:cached.size,total:file.bytes});return cached}
  const key="file:"+node.id+":"+file.revision;
  if(reads.has(key))return reads.get(key);
  const task=(async()=>{
   const chunks=[];let bytes=0;
   for(let part=0;part<file.count;part++){
    ensure();shouldStop?.();const r=await request("chunk",{id:node.id,revision:file.revision,part});ensure();
    const chunk=decodeChunk(r.content);if(chunk.size!==Math.min(CHUNK_BYTES,file.bytes-bytes)||await sha256(chunk)!==r.hash)throw Error("chunk_integrity_failed");
    chunks.push(chunk);bytes+=chunk.size;onProgress({bytes,total:file.bytes});
   }
   const blob=new Blob(chunks,{type:file.mime});if(blob.size!==file.bytes||await sha256(blob)!==file.hash)throw Error("file_integrity_failed");
   ensure();await store.fileCache(node.id,file.revision,blob);return blob;
  })().finally(()=>reads.delete(key));reads.set(key,task);return task;
 }
 async function write(node,options){ensure();const result=await store.commit(node,options);status({state:"pending"});schedule();return result}
 function online(){if(!valid()||blocked)return;clearTimeout(timer);timer=null;backoff=delay;schedule(0)}
 events?.addEventListener?.("online",online);
 schedule();
 return Object.freeze({read,list,write,writeFile,readFile,sync,psContext:snapshotPS,close(){closed=true;events?.removeEventListener?.("online",online);clearTimeout(timer);timer=null;store.close()}});
}
