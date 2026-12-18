import {CHUNK_BYTES,MAX_FILE_BYTES,validFile,sha256,encodeChunk,decodeChunk} from "./file-contract.js";
import {validProAudit} from "./ps-contract.js";
import {openProStorage} from "./storage.js";
import {snapshotPS,uuid} from "./contract.js";
// Only public Linker commands are exposed. Transport and storage can be replaced in tests.
export async function createProPlugin({owner,deviceId,request,storeFactory=openProStorage,notify=()=>{},authorized,delay=1200,maxRetry=30000,events=globalThis.window}){
 if(!authorized()||!uuid(deviceId))throw Error("member_required");
 const init=await request("init",{deviceId});
 if(!authorized()||!uuid(init.workspace))throw Error("member_required");
 const store=await storeFactory({owner,workspace:init.workspace});
 let closed=false,timer=null,running=null,backoff=delay,blocked=false,psTimer=null,psRunning=null,psBackoff=delay;
 const reads=new Map(),pages=new Map(),nodeTimes=new Map(),TTL=30000,valid=()=>!closed&&authorized();
 const ensure=()=>{if(!valid())throw Error("member_required")};
 function status(value){if(valid())try{notify(value)}catch{}}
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
     let staged=new Set();
     if(init.features?.resume&&file.count>1){const r=await request("stage_status",{deviceId,operationId:op.operationId,id:op.node.id,revision:file.revision});ensure();if(!Array.isArray(r.parts)||r.parts.some(p=>!Number.isInteger(p)||p<0||p>=file.count))throw Error("invalid_stage_status");staged=new Set(r.parts)}
     let uploaded=staged.size;status({state:"file_upload",done:uploaded,total:file.count});
     for(let part=0;part<file.count;part++){
      if(staged.has(part))continue;
      ensure();const chunk=blob.slice(part*CHUNK_BYTES,(part+1)*CHUNK_BYTES);
      const response=await request("stage",{deviceId,operationId:op.operationId,id:op.node.id,revision:file.revision,part,content:await encodeChunk(chunk),hash:await sha256(chunk)});
      if(!response?.ack)throw Error("chunk_receipt_missing");
      status({state:"file_upload",done:++uploaded,total:file.count});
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
  if(cached&&(cached.pending||cached.conflict||!refresh&&Date.now()-(nodeTimes.get(id)||0)<TTL))return cached;
  if(reads.has(id))return reads.get(id);
  const task=(async()=>{try{const result=await request("get",{id});ensure();if(!result.node)return null;nodeTimes.set(id,Date.now());return store.mergeRemote(result.node)}catch(e){ensure();if(cached)return cached;throw e}})().finally(()=>reads.delete(id));
  reads.set(id,task);return task;
 }
 async function list(parent=null,cursor=null,{refresh=false}={}){
  ensure();const key=JSON.stringify([parent,cursor]);const cached=await store.cachedPage(parent,cursor);ensure();
  // Only refresh a visible page on explicit demand or its first access in this session.
  if(!refresh&&cached&&Date.now()-(pages.get(key)||0)<TTL)return {...cached,source:"cache"};
  if(reads.has("page:"+key))return reads.get("page:"+key);
  const task=(async()=>{
   try{const result=await request("list",{parent,cursor});ensure();await store.cachePage(parent,cursor,result);pages.set(key,Date.now());for(const node of result.nodes)nodeTimes.set(node.id,Date.now());return {...await store.cachedPage(parent,cursor),source:"cloud"}}
   catch(e){ensure();if(cached)return {...cached,source:"stale-cache"};
    // A locally created directory has no unknown remote children until its create is acknowledged.
    const own=parent&&await store.read(parent);
    if(own?.pending&&own.revision===1&&own.metadata?.fsType==="directory"&&!cursor)return {nodes:(await store.localChildren(parent)).filter(n=>!n.deleted),cursor:null,source:"local"};
    throw e}
  })().finally(()=>reads.delete("page:"+key));reads.set("page:"+key,task);return task;
 }
 async function lookup(parent,name){
  ensure();const local=await store.findLocal(parent,name);ensure();
  if(local?.pending||local?.conflict)return local;
  if(!init.features?.lookup){const seen=new Set();let cursor=null;do{const p=await list(parent,cursor);const found=p.nodes.find(n=>n.name===name&&n.metadata?.fsType);if(found)return found;cursor=p.cursor;if(cursor&&seen.has(cursor))throw Error("pagination_cycle");seen.add(cursor)}while(cursor);return null}
  const key=JSON.stringify([parent,name]);if(local&&Date.now()-(nodeTimes.get(local.id)||0)<TTL)return local;
  const taskKey="lookup:"+key;if(reads.has(taskKey))return reads.get(taskKey);
  const task=(async()=>{try{const r=await request("lookup",{parent,name});ensure();if(r.node){if(r.node.parent!==parent||r.node.name!==name)throw Error("invalid_entry");nodeTimes.set(r.node.id,Date.now());const merged=await store.mergeRemote(r.node);return merged.deleted?null:merged}
   if(local)await store.forgetEntry(parent,name,local.id);return await store.findLocal(parent,name)??null;
  }catch(e){ensure();if(local)return local;const own=parent&&await store.read(parent);if(own?.pending&&own.revision===1)return null;throw e}})().finally(()=>reads.delete(taskKey));reads.set(taskKey,task);return task;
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
    ensure();shouldStop?.();const expected=Math.min(CHUNK_BYTES,file.bytes-bytes);
    const saved=await store.downloadRead(node.id,file.revision,part);let chunk;
    if(saved?.blob?.size===expected&&await sha256(saved.blob)===saved.hash)chunk=saved.blob;
    else {const r=await request("chunk",{id:node.id,revision:file.revision,part});ensure();chunk=decodeChunk(r.content);
     if(chunk.size!==expected||await sha256(chunk)!==r.hash)throw Error("chunk_integrity_failed");
     await store.downloadWrite(node.id,file.revision,part,chunk,r.hash)}

    chunks.push(chunk);bytes+=chunk.size;onProgress({bytes,total:file.bytes});status({state:"file_download",done:bytes,total:file.bytes});
   }
   const blob=new Blob(chunks,{type:file.mime});if(blob.size!==file.bytes||await sha256(blob)!==file.hash){await store.downloadClear(node.id,file.revision);throw Error("file_integrity_failed")}
   ensure();await store.fileCache(node.id,file.revision,blob);status({state:"downloaded",done:bytes,total:file.bytes});return blob;
  })().finally(()=>reads.delete(key));reads.set(key,task);return task;
 }
 async function write(node,options){ensure();const result=await store.commit(node,options);nodeTimes.set(node.id,Date.now());status({state:"pending"});schedule();return result}
 function schedulePS(ms=delay){if(!valid()||psTimer!==null)return;psTimer=setTimeout(()=>{psTimer=null;void syncPS().catch(()=>{})},ms)}
 async function syncPS(){ensure();if(psRunning)return psRunning;psRunning=(async()=>{try{
  const rows=await store.batchPS();if(!rows.length)return;ensure();const r=await request("ps_push",{rows});ensure();if(!Array.isArray(r.ids)||r.ids.length!==rows.length||rows.some(x=>!r.ids.includes(x.id)))throw Error("ps_receipt_missing");
  await store.ackPS(r.ids);psBackoff=delay;if((await store.batchPS()).length)schedulePS();
 }catch(e){if(valid()){schedulePS(psBackoff);psBackoff=Math.min(maxRetry,psBackoff*2)}throw e}})().finally(()=>{psRunning=null});return psRunning}
 async function archivePS(rows){ensure();if(!Array.isArray(rows)||rows.length>256)throw Error("invalid_ps_batch");const count=await store.queuePS(rows.filter(validProAudit));if(count)schedulePS();return count}
 async function listPS(offset,limit){ensure();const page=await request("ps_list",{offset,limit});ensure();return page}
 function online(){pages.clear();nodeTimes.clear();if(!valid())return;clearTimeout(psTimer);psTimer=null;psBackoff=delay;schedulePS(0);if(blocked)return;clearTimeout(timer);timer=null;backoff=delay;schedule(0)}
 events?.addEventListener?.("online",online);
 const visibility=()=>{if(globalThis.document?.visibilityState==="visible")online()};globalThis.document?.addEventListener?.("visibilitychange",visibility);
 schedule();schedulePS();
 return Object.freeze({read,list,lookup,write,writeFile,readFile,sync,archivePS,listPS,syncPS,psContext:snapshotPS,close(){closed=true;events?.removeEventListener?.("online",online);globalThis.document?.removeEventListener?.("visibilitychange",visibility);clearTimeout(timer);clearTimeout(psTimer);timer=null;psTimer=null;store.close()}});
}
