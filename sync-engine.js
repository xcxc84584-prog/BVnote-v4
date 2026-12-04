import {CORE} from "./linkcore.js?v=0094";
import {localScope} from "./local-store.js?v=0094";
import {collectChanges,validCursor} from "./sync-checkpoints.js?v=0094";
const limit=CORE.storageProvider.localCommit.maxOperations;
// A Drive cursor is only an invalidation hint; verified snapshots are the source of truth.
// One checkpoint per stream; all pages must succeed before advancing it.
export function createSyncEngine({descriptor,store,request,scan,push,record=()=>{},signal,clock=()=>performance.now()}){
 const active=new Map();function pull(stream,{onScan}={}){if(active.has(stream))return active.get(stream);const run=()=>perform(stream,onScan),locks=globalThis.navigator?.locks;const p=(locks?locks.request("cluster-note-tsac-sync:"+JSON.stringify([localScope(descriptor),stream]),{mode:"exclusive",...(signal?{signal}:{})},run):run()).finally(()=>active.delete(stream));active.set(stream,p);return p}
 async function perform(stream,onScan){const start=clock();let count=0,blocked=0,ok=false,reused=0,downloaded=0,scanned=false;
  try{signal?.throwIfAborted();const checkpoint=await store.checkpoint(descriptor,stream),revision=checkpoint?.revision??0;let cursor=checkpoint?.cursor,full=!cursor||checkpoint?.scanning===true,changed=false;
   if(cursor){const delta=await collectChanges(request,cursor,signal);if(delta.reset){full=true;cursor=null}else{cursor=delta.cursor;changed=delta.changed}}
   if(!cursor){const initial=await request({});if(initial.ok!==true||!validCursor(initial.cursor))throw Error("invalid_sync_cursor");cursor=initial.cursor}
   if(full||changed){scanned=true;await store.beginRemoteScan(descriptor,stream,revision);for await(const page of scan(stream,{signal,full,onProgress:stats=>{reused=stats.reused;downloaded=stats.downloaded;try{onScan?.(stats)}catch{}}})){signal?.throwIfAborted();if(!Array.isArray(page)||page.length>limit)throw Error("invalid_sync_page");const result=await store.applyRemote(descriptor,stream,revision,page);count+=result.merged;blocked+=result.blocked}}
   signal?.throwIfAborted();await store.applyRemote(descriptor,stream,revision,[],{cursor,advance:true});ok=true;return {count,blocked,full,cursor,scanned,reused,downloaded}
  }finally{try{record("storage","sync_pull",{ok,count,blocked,reused,downloaded,durationMs:Math.round(clock()-start)})}catch{}}
 }
 async function sync(stream){const pulled=await pull(stream);if(pulled.blocked||(await store.conflicts(descriptor)).length)return {...pulled,blocked:true};const result=push?await push():null;return {pulled,push:result}}
 return {pull,sync};
}
