import {CORE} from "./linkcore.js?v=0079";
const C=CORE.storageProvider.cloudCommit,X=CORE.storageProvider.syncUI.execution;
// A bounded root-wide cycle. Push always preflights remote versions; Pull never writes remotely.
export async function executeSyncCycle({mode="sync",streams,engine,commit,store,descriptor,signal,record=()=>{},onProgress=()=>{}}){
 if(!X.modes.includes(mode))throw Error("invalid_sync_mode");
 const steps=mode==="pull"?["prepare","pull","finish"]:["prepare","pull","push","finish"];
 let stage="prepare",completed=0,streamsDone=0,streamsTotal=0,ackCount=0,merged=0,remaining=null;
 const publish=()=>{try{onProgress({stage,completed,total:steps.length,streamsDone,streamsTotal,ackCount,merged,remaining})}catch{}};
 async function step(name,fn){signal?.throwIfAborted();stage=name;publish();const start=performance.now();let ok=false;try{const result=await fn();signal?.throwIfAborted();ok=!result?.blocked;if(ok)completed++;publish();return result}finally{try{record("storage",X.events[name],{ok,durationMs:Math.round(performance.now()-start),operation:mode})}catch{}}}
 const scoped=await step("prepare",async()=>{const list=[...new Set(await streams())];streamsTotal=list.length;return list});
 const pulled=await step("pull",async()=>{for(const stream of scoped){signal?.throwIfAborted();const r=await engine.pull(stream);streamsDone++;merged+=r.count??0;publish();if(r.blocked)return {blocked:true,reason:"sync_conflict"}}if((await store.conflicts(descriptor)).length)return {blocked:true,reason:"sync_conflict"};return {}});
 if(pulled.blocked)return {...pulled,ackCount,merged};
 if(mode!=="pull"){
  const pushed=await step("push",async()=>{for(let i=0;i<C.maxRequestsPerCycle;i++){signal?.throwIfAborted();const r=await commit.flush();ackCount+=r.ackCount??0;publish();if(r.blocked)return r;if(r.empty||!r.ackCount)break}return {}});
  if(pushed.blocked)return {...pushed,ackCount,merged};
 }
 await step("finish",async()=>{const s=await store.summary(descriptor);remaining=s.pendingCount;return {}});
 return {ackCount,merged,remaining,partial:mode!=="pull"&&remaining>0,empty:mode!=="pull"&&ackCount===0&&remaining===0};
}
