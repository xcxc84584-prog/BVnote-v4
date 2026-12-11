import {CORE} from "./linkcore.js?v=0129";
import {createLocalStore} from "./local-store.js?v=0129";
import {createCommitOutbox} from "./commit-outbox.js?v=0129";
import {createCloudCommit,createCloudCommitTransport} from "./cloud-commit.js?v=0129";
import {createCloudRequest} from "./cloud-filesystem.js?v=0129";
import {createCloudSnapshotScanner} from "./sync-snapshot.js?v=0129";
import {createSyncEngine} from "./sync-engine.js?v=0129";
import {createAttachmentOutbox} from "./attachment-outbox.js?v=0129";
import {createCommitLeader} from "./commit-leader.js?v=0129";
import {attachSyncRecovery} from "./sync-recovery.js?v=0129";
import {syncPreferences} from "./sync-preferences.js?v=0129";
import {createCommitScheduler} from "./commit-scheduler.js?v=0129";
import {executeSyncCycle} from "./sync-cycle.js?v=0129";
import {manualTransferEnabled,automaticTransferEnabled,verifyTransferCapability} from "./sync-policy.js?v=0129";
// Session owner supplies current credentials, never persist bearer tokens in IndexedDB.
// Activation remains explicitly gated until all entity materializers and recovery paths are ready.
export function createSyncSession({descriptor,getToken,fetcher=fetch,record=()=>{},store=createLocalStore(),streams=()=>[],onPull=()=>{},prepare=async()=>({}),finish=async()=>({}),preferences=syncPreferences,intervalMs=preferences.value.intervalMs,enabled=manualTransferEnabled,automatic=automaticTransferEnabled,locks=globalThis.navigator?.locks}){
 const abort=new AbortController(),signal=abort.signal;let chainId=null,progress=null,manualStop=null;const emit=record;record=(kind,event,detail={})=>{try{emit(kind,event,{...detail,...(chainId?{chainId}:{})})}catch{}if(event==="attachment_progress"&&progress)try{progress({attachment:{bytes:detail.bytes,total:detail.total}})}catch{}};const options={getToken,fetcher,record,signal,getChain:()=>chainId?{chainId}:null};
 const request=createCloudRequest(options),leader=createCommitLeader(descriptor,{signal,locks}),attachments=createAttachmentOutbox({descriptor,store,request,record,signal});
 const outbox=createCommitOutbox({store,record}),commit=createCloudCommit({descriptor,outbox,attachments,record,send:createCloudCommitTransport(options)});
 const scan=createCloudSnapshotScanner({descriptor,request:createCloudRequest(options),store,record});
 const engine=createSyncEngine({descriptor,store,record,signal,scan,request:createCloudCommitTransport({...options,operation:CORE.storageProvider.sync.route})});
 const X=CORE.storageProvider.syncUI.execution,M=CORE.storageProvider.manualTransfer;
 const capability=createCloudCommitTransport({...options,operation:M.route});
 async function preflight(){try{const r=await capability({});return verifyTransferCapability(r,descriptor)?{ok:true}:{blocked:true,reason:"tsac_capability_mismatch"}}catch(e){if(signal.aborted)throw e;return {blocked:true,reason:["reauthorize","mirror_login_required"].includes(e?.message)?e.message:"tsac_capability_unavailable"}}}
 const scheduler=createCommitScheduler({run:async(request)=>{const mode=request?.mode??"sync";state={running:true,blocked:false,reason:null,mode};chainId=request?.chainId??crypto.randomUUID();progress=request?.onProgress??null;manualStop=request?.shouldStop??null;const started=performance.now();let ok=false;record("storage","tsac_sync_start",{operation:mode});try{const result=globalThis.navigator?.onLine===false?{skipped:true,reason:"offline"}:await leader.run(()=>executeSyncCycle({mode,streams,engine,commit,store,descriptor,signal,record,preflight,prepare,finish,onPull:(stream,result)=>onPull(stream,result,chainId),onProgress:progress??undefined,shouldStop:()=>!!manualStop?.()}));state={running:false,blocked:!!result?.blocked,reason:result?.reason??null,mode};ok=!result?.blocked&&!result?.skipped&&!result?.cancelled;return result}catch(e){state={running:false,blocked:false,reason:"retry",mode};throw e}finally{record("storage","tsac_sync_end",{operation:mode,ok,durationMs:Math.round(performance.now()-started)});progress=null;manualStop=null;chainId=null}},record,intervalMs});let detach=null,unsubscribe=null,disposed=false,resolving=null,state={running:false,blocked:false,reason:null};
 function requestCycle(mode,options={}){if(!X.modes.includes(mode))return Promise.reject(Error("invalid_sync_mode"));if(disposed||!enabled())return Promise.resolve({blocked:true,reason:"commit_disabled"});if(scheduler.busy||resolving)return Promise.resolve({skipped:true,reason:"sync_busy"});return scheduler.flush({mode,onProgress:options.onProgress,chainId:options.chainId,shouldStop:options.shouldStop}).then(r=>{if(!disposed&&automatic()&&preferences.value.batch&&!r?.blocked&&!r?.cancelled)scheduler.start();return r})}
 function resolveConflict(expected,choice,options={}){
 if(disposed||!enabled())return Promise.resolve({blocked:true,reason:"commit_disabled"});
 if(scheduler.busy||state.running||resolving)return Promise.resolve({skipped:true,reason:"sync_busy"});
 scheduler.stop();const id=options.chainId??crypto.randomUUID(),started=performance.now();let ok=false;
 resolving=Promise.resolve().then(()=>leader.run(async()=>{signal.throwIfAborted();const resolved=await store.resolveTextConflict(descriptor,expected,{choice,copyId:crypto.randomUUID(),operationId:crypto.randomUUID(),createdAt:new Date().toISOString()});const remaining=(await store.conflicts(descriptor)).length;state={running:false,blocked:remaining>0,reason:remaining?"sync_conflict":null};if(!signal.aborted)try{await onPull(JSON.stringify(["messages",expected.container]),{scanned:true},id)}catch{}ok=true;return {...resolved,remaining}})).finally(()=>{resolving=null;record("storage",X.events.conflictResolve,{chainId:id,operation:choice,ok,durationMs:Math.round(performance.now()-started)});if(!disposed&&automatic()&&preferences.value.batch&&!state.blocked)scheduler.start()});
 return resolving
 }
 return {resolveConflict,push:options=>requestCycle("push",options),pull:options=>requestCycle("pull",options),sync:options=>requestCycle("sync",options),start(){if(disposed||!enabled()||!automatic())return false;const apply=p=>{scheduler.setIntervalMs(p.intervalMs);if(automatic()&&p.batch&&!state.blocked&&!resolving)scheduler.start();else scheduler.stop()};unsubscribe??=preferences.subscribe(apply);apply(preferences.value);detach??=attachSyncRecovery({record,resume:()=>scheduler.running?scheduler.flush():null});return true},flush(){return requestCycle("sync")},get status(){return {...state,running:state.running||!!resolving}},setIntervalMs:scheduler.setIntervalMs,async dispose(){disposed=true;unsubscribe?.();detach?.();scheduler.stop();abort.abort();await scheduler.settle();if(resolving)try{await resolving}catch{}await store.close()}};
}
