import {CORE} from "./linkcore.js?v=0123";
import {SyncCancelled,checkSyncCancel} from "./sync-cancel.js?v=0123";
const C=CORE.storageProvider.cloudCommit,X=CORE.storageProvider.syncUI.execution;
// A bounded root-wide cycle. Push always preflights remote versions; Pull never writes remotely.
export async function executeSyncCycle({mode="sync",streams,engine,commit,store,descriptor,signal,record=()=>{},onPull=()=>{},onProgress=()=>{},shouldStop=()=>false,preflight=async()=>({ok:true}),prepare=async()=>({}),finish=async()=>({})}){
 if(!X.modes.includes(mode))throw Error("invalid_sync_mode");
 const steps=mode==="pull"?["prepare","pull","finish"]:["prepare","pull","push","finish"];
 let stage="prepare",completed=0,streamsDone=0,streamsTotal=0,ackCount=0,merged=0,remaining=null,reused=0,downloaded=0;
 const publish=()=>{try{onProgress({stage,completed,total:steps.length,streamsDone,streamsTotal,ackCount,merged,remaining,reused,downloaded})}catch{}};
 async function step(name,fn){signal?.throwIfAborted();checkSyncCancel(shouldStop);stage=name;try{onProgress({detail:null})}catch{}publish();const start=performance.now();let ok=false;try{const result=await fn();signal?.throwIfAborted();ok=!result?.blocked;if(ok)completed++;publish();return result}finally{try{record("storage",X.events[name],{ok,durationMs:Math.round(performance.now()-start),operation:mode})}catch{}}}
 try{const prepared=await step("prepare",async()=>{const capability=await preflight();if(capability?.blocked)return capability;checkSyncCancel(shouldStop);const prepared=await prepare({mode,signal,shouldStop,onProgress});if(prepared?.blocked)return prepared;const list=[...new Set(await streams())];streamsTotal=list.length;return {list}});if(prepared.blocked)return {...prepared,ackCount,merged};const scoped=prepared.list;
 const pulled=await step("pull",async()=>{for(const stream of scoped){signal?.throwIfAborted();checkSyncCancel(shouldStop);const r=await engine.pull(stream,{onScan:stats=>{try{onProgress({scan:{...stats,reused:reused+stats.reused,downloaded:downloaded+stats.downloaded}})}catch{}}});streamsDone++;merged+=r.count??0;reused+=r.reused??0;downloaded+=r.downloaded??0;publish();try{await onPull(stream,r)}catch{try{record("error","tsac_workspace_refresh",{ok:false,operation:mode})}catch{}}if(r.blocked)return {blocked:true,reason:"sync_conflict"}}if((await store.conflicts(descriptor)).length)return {blocked:true,reason:"sync_conflict"};return {}});
 if(pulled.blocked)return {...pulled,ackCount,merged};
 if(mode!=="pull"){
  const pushed=await step("push",async()=>{for(let i=0;i<C.maxRequestsPerCycle;i++){signal?.throwIfAborted();checkSyncCancel(shouldStop);const r=await commit.flush({shouldStop});ackCount+=r.ackCount??0;publish();if(r.blocked)return r;if(r.empty||!r.ackCount)break}return {}});
  if(pushed.blocked){const s=await store.summary(descriptor);remaining=s.pendingCount;publish();return {...pushed,ackCount,merged,remaining}}
 }
 const finished=await step("finish",async()=>{const r=await finish({mode,signal,shouldStop,onProgress});if(Number.isSafeInteger(r?.merged))merged=r.merged;const s=await store.summary(descriptor);remaining=s.pendingCount+(r?.unstaged??0);return r??{}});if(finished.blocked)return {...finished,ackCount,merged,remaining};
 return {ackCount,merged:finished.merged??merged,remaining,partial:!!finished.partial||mode!=="pull"&&remaining>0,empty:mode!=="pull"&&ackCount===0&&remaining===0};
 }catch(e){if(!(e instanceof SyncCancelled))throw e;const s=await store.summary(descriptor);remaining=s.pendingCount;publish();return {cancelled:true,reason:"sync_cancelled",ackCount,merged,remaining}}
}
