import {CORE} from "./linkcore.js?v=0130";
import {checkSyncCancel} from "./sync-cancel.js?v=0130";
import {createCommitOutbox} from "./commit-outbox.js?v=0130";
import {commitReason,commitDiagnosticEvent} from "./commit-diagnostics.js?v=0130";
import {transportMetrics,validStorageUUID} from "./storage-telemetry.js?v=0130";
const C=CORE.storageProvider.cloudCommit,A=CORE.agentAPI;
export function classifyCommitFailure(e){if(["unresolved_sync_conflict","stale_commit_ack","version_conflict","storage_conflict","binding_changed","reauthorize","commit_disabled","forbidden","outside_scope","unauthorized"].includes(e?.message))return e.message;if([400,401,403,404,409,413].includes(e?.status))return "commit_rejected";return null}
const bytes=s=>new TextEncoder().encode(s).length;
export function createCloudCommit({descriptor,outbox=createCommitOutbox(),send,attachments,record=()=>{},clock=()=>performance.now()}){
 let active=null;function flush({shouldStop}={}){if(active)return active;active=perform(shouldStop).finally(()=>{active=null});return active}
 async function perform(shouldStop){const start=clock();let batch,ok=false,ackCount=0,diagnostic=null;const block=reason=>{diagnostic=commitReason(reason);return {batchId:batch?.batchId,ackCount,blocked:true,reason,diagnostic}};
  try{checkSyncCancel(shouldStop);batch=await outbox.prepare(descriptor);if(!batch){ok=true;return {empty:true}}
   const done=new Set(batch.acknowledged||[]),remaining=batch.commands.filter(c=>!done.has(c.operationId)),commands=[];
   if(remaining[0]?.channel==="data"&&attachments){try{commands.push(await attachments.prepare(batch,remaining[0],{shouldStop}))}catch(e){if(e.attachmentBlocked)return block(e.message);throw e}}else for(const cmd of remaining){if(cmd.channel!=="control"||commands.length>=C.maxControlCommandsPerRequest)break;const next=[...commands,cmd];if(bytes(JSON.stringify({batchId:batch.batchId,commands:next,chainId:batch.batchId,requestId:batch.batchId}))>A.maxBodyBytes)break;commands.push(cmd)}
   if(!commands.length)return block("data_or_oversize_command");
   checkSyncCancel(shouldStop);const result=await send({batchId:batch.batchId,commands});
   if(result?.ok!==true||result.batchId!==batch.batchId||!Array.isArray(result.results)||result.results.length!==commands.length)throw Error("invalid_commit_response");
   const acks=[];let reason=null;
   for(let i=0;i<commands.length;i++){const r=result.results[i];if(r?.operationId!==commands[i].operationId)throw Error("invalid_commit_response");if(r.status==="ack"){if(reason)throw Error("noncausal_commit_ack");acks.push(r)}else{if(!["retry","unsupported","conflict","uncertain","dependency","deferred"].includes(r.status))throw Error("invalid_commit_response");if(!reason){reason=r.status;diagnostic=commitReason(r.reason)}}}
   if(acks.length){await outbox.acknowledge(descriptor,batch.batchId,acks);ackCount=acks.length}
   if(reason==="retry")throw Object.assign(Error("commit_retry"),{diagnostic});
   ok=!reason;return {batchId:batch.batchId,ackCount,blocked:!!reason,reason,...(diagnostic?{diagnostic}:{})}
  }catch(e){const reason=classifyCommitFailure(e);if(reason)return block(reason);diagnostic??=commitReason(e?.diagnostic??e?.message);throw Object.assign(e,{diagnostic})}finally{try{if(diagnostic)record("storage",commitDiagnosticEvent,{ok:false,reason:diagnostic});record("storage","cloud_commit",{batchId:batch?.batchId,ok,count:batch?.commandCount??0,ackCount,durationMs:Math.round(clock()-start)})}catch{}}
 }
 return {flush};
}
export function createCloudCommitTransport({getToken,fetcher=fetch,record=()=>{},signal,operation=C.route,getChain=()=>null}){
 return async body=>{const started=performance.now(),requestId=crypto.randomUUID(),chainId=getChain()?.chainId??requestId,route=CORE.storageProvider.cloud.basePath+"/"+operation;let status=null,ok=false,bytesIn=0,bytesOut=0,trace=null;
  try{signal?.throwIfAborted();const token=await getToken();signal?.throwIfAborted();if(!token)throw Error("reauthorize");const payload=JSON.stringify({...body,chainId,requestId});bytesIn=bytes(payload);
   const timeout=AbortSignal.timeout(A.timeoutMs),response=await fetcher(CORE.apiOrigin+route,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:payload,cache:"no-store",signal:signal?AbortSignal.any([signal,timeout]):timeout});status=response.status;const raw=await response.text();bytesOut=bytes(raw);const data=JSON.parse(raw);trace=validStorageUUID(data.trace)?data.trace:null;if(!response.ok)throw Object.assign(Error(data.error||"commit_failed"),{status:response.status});ok=data.ok===true;return data
  }finally{try{record("http",CORE.storageProvider.events.http,{chainId,requestId,operation,route,method:"POST",status,ok,trace,...transportMetrics(bytesIn,bytesOut,performance.now()-started)});if(trace)record("storage","storage_trace",{chainId,requestId,trace,ok})}catch{}}
 }
}
