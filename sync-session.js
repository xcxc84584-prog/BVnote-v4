import {CORE} from "./linkcore.js?v=0079";
import {createLocalStore} from "./local-store.js?v=0079";
import {createCommitOutbox} from "./commit-outbox.js?v=0079";
import {createCloudCommit,createCloudCommitTransport} from "./cloud-commit.js?v=0079";
import {createCloudRequest} from "./cloud-filesystem.js?v=0079";
import {createCloudSnapshotScanner} from "./sync-snapshot.js?v=0079";
import {createSyncEngine} from "./sync-engine.js?v=0079";
import {createAttachmentOutbox} from "./attachment-outbox.js?v=0079";
import {createCommitLeader} from "./commit-leader.js?v=0079";
import {attachSyncRecovery} from "./sync-recovery.js?v=0079";
import {syncPreferences} from "./sync-preferences.js?v=0079";
import {createCommitScheduler} from "./commit-scheduler.js?v=0079";
// Session owner supplies current credentials, never persist bearer tokens in IndexedDB.
// Activation remains explicitly gated until all entity materializers and recovery paths are ready.
export function createSyncSession({descriptor,getToken,fetcher=fetch,record=()=>{},store=createLocalStore(),streams=()=>[],preferences=syncPreferences,intervalMs=preferences.value.intervalMs}){
 const abort=new AbortController(),signal=abort.signal;let chainId=null;const emit=record;record=(kind,event,detail={})=>emit(kind,event,{...detail,...(chainId?{chainId}:{})});const options={getToken,fetcher,record,signal,getChain:()=>chainId?{chainId}:null};
 const request=createCloudRequest(options),leader=createCommitLeader(descriptor,{signal}),attachments=createAttachmentOutbox({descriptor,store,request,record,signal});
 const outbox=createCommitOutbox({store,record}),commit=createCloudCommit({descriptor,outbox,attachments,record,send:createCloudCommitTransport(options)});
 const scan=createCloudSnapshotScanner({descriptor,request:createCloudRequest(options),store});
 const engine=createSyncEngine({descriptor,store,record,signal,scan,request:createCloudCommitTransport({...options,operation:CORE.storageProvider.sync.route})});
 async function run(){signal.throwIfAborted();for(const stream of new Set(await streams())){const r=await engine.pull(stream);if(r.blocked)return {blocked:true,reason:"sync_conflict"}}if((await store.conflicts(descriptor)).length)return {blocked:true,reason:"sync_conflict"};let result;for(let i=0;i<CORE.storageProvider.cloudCommit.maxRequestsPerCycle;i++){signal.throwIfAborted();result=await commit.flush();if(result.empty||result.blocked||!result.ackCount)break}return result}
 const scheduler=createCommitScheduler({run:async()=>{state={running:true,blocked:false,reason:null};chainId=crypto.randomUUID();const started=performance.now();record("storage","tsac_sync_start");try{const result=globalThis.navigator?.onLine===false?{skipped:true,reason:"offline"}:await leader.run(run);state={running:false,blocked:!!result?.blocked,reason:result?.reason??null};return result}catch(e){state={running:false,blocked:false,reason:"retry"};throw e}finally{record("storage","tsac_sync_end",{ok:!state.blocked&&state.reason!=="retry",durationMs:Math.round(performance.now()-started)});chainId=null}},record,intervalMs});let detach=null,unsubscribe=null,disposed=false,state={running:false,blocked:false,reason:null};
 return {start(){if(disposed||!CORE.storageProvider.localCommit.enabled)return false;const apply=p=>{scheduler.setIntervalMs(p.intervalMs);if(p.batch&&!state.blocked)scheduler.start();else scheduler.stop()};unsubscribe??=preferences.subscribe(apply);apply(preferences.value);detach??=attachSyncRecovery({record,resume:()=>scheduler.running?scheduler.flush():null});return true},flush(){if(disposed||!CORE.storageProvider.localCommit.enabled)return Promise.resolve({blocked:true,reason:"commit_disabled"});return scheduler.flush().then(r=>{if(!disposed&&preferences.value.batch&&!r?.blocked)scheduler.start();return r})},get status(){return {...state}},setIntervalMs:scheduler.setIntervalMs,async dispose(){disposed=true;unsubscribe?.();detach?.();scheduler.stop();abort.abort();await scheduler.settle();await store.close()}};
}
