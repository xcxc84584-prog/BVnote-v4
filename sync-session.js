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
import {executeSyncCycle} from "./sync-cycle.js?v=0079";
// Session owner supplies current credentials, never persist bearer tokens in IndexedDB.
// Activation remains explicitly gated until all entity materializers and recovery paths are ready.
export function createSyncSession({descriptor,getToken,fetcher=fetch,record=()=>{},store=createLocalStore(),streams=()=>[],onPull=()=>{},preferences=syncPreferences,intervalMs=preferences.value.intervalMs}){
 const abort=new AbortController(),signal=abort.signal;let chainId=null,progress=null;const emit=record;record=(kind,event,detail={})=>{try{emit(kind,event,{...detail,...(chainId?{chainId}:{})})}catch{}if(event==="attachment_progress"&&progress)try{progress({attachment:{bytes:detail.bytes,total:detail.total}})}catch{}};const options={getToken,fetcher,record,signal,getChain:()=>chainId?{chainId}:null};
 const request=createCloudRequest(options),leader=createCommitLeader(descriptor,{signal}),attachments=createAttachmentOutbox({descriptor,store,request,record,signal});
 const outbox=createCommitOutbox({store,record}),commit=createCloudCommit({descriptor,outbox,attachments,record,send:createCloudCommitTransport(options)});
 const scan=createCloudSnapshotScanner({descriptor,request:createCloudRequest(options),store,record});
 const engine=createSyncEngine({descriptor,store,record,signal,scan,request:createCloudCommitTransport({...options,operation:CORE.storageProvider.sync.route})});
 const X=CORE.storageProvider.syncUI.execution;
 const scheduler=createCommitScheduler({run:async(request)=>{const mode=request?.mode??"sync";state={running:true,blocked:false,reason:null,mode};chainId=request?.chainId??crypto.randomUUID();progress=request?.onProgress??null;const started=performance.now();let ok=false;record("storage","tsac_sync_start",{operation:mode});try{const result=globalThis.navigator?.onLine===false?{skipped:true,reason:"offline"}:await leader.run(()=>executeSyncCycle({mode,streams,engine,commit,store,descriptor,signal,record,onPull:(stream,result)=>onPull(stream,result,chainId),onProgress:progress??undefined}));state={running:false,blocked:!!result?.blocked,reason:result?.reason??null,mode};ok=!result?.blocked&&!result?.skipped;return result}catch(e){state={running:false,blocked:false,reason:"retry",mode};throw e}finally{record("storage","tsac_sync_end",{operation:mode,ok,durationMs:Math.round(performance.now()-started)});progress=null;chainId=null}},record,intervalMs});let detach=null,unsubscribe=null,disposed=false,state={running:false,blocked:false,reason:null};
 function requestCycle(mode,options={}){if(!X.modes.includes(mode))return Promise.reject(Error("invalid_sync_mode"));if(disposed||!CORE.storageProvider.localCommit.enabled)return Promise.resolve({blocked:true,reason:"commit_disabled"});if(scheduler.busy)return Promise.resolve({skipped:true,reason:"sync_busy"});return scheduler.flush({mode,onProgress:options.onProgress,chainId:options.chainId}).then(r=>{if(!disposed&&preferences.value.batch&&!r?.blocked)scheduler.start();return r})}
 return {push:options=>requestCycle("push",options),pull:options=>requestCycle("pull",options),sync:options=>requestCycle("sync",options),start(){if(disposed||!CORE.storageProvider.localCommit.enabled)return false;const apply=p=>{scheduler.setIntervalMs(p.intervalMs);if(p.batch&&!state.blocked)scheduler.start();else scheduler.stop()};unsubscribe??=preferences.subscribe(apply);apply(preferences.value);detach??=attachSyncRecovery({record,resume:()=>scheduler.running?scheduler.flush():null});return true},flush(){return requestCycle("sync")},get status(){return {...state}},setIntervalMs:scheduler.setIntervalMs,async dispose(){disposed=true;unsubscribe?.();detach?.();scheduler.stop();abort.abort();await scheduler.settle();await store.close()}};
}
