import {CORE} from "./linkcore.js?v=0127";
import {createLocalStore,localScope} from "./local-store.js?v=0127";
const C=CORE.storageProvider.localCommit;
export function createLocalCommit({store=createLocalStore(),record=()=>{},clock=()=>performance.now(),uuid=()=>crypto.randomUUID(),now=()=>new Date().toISOString()}={}){
 const log=(event,detail)=>{try{record("storage",event,detail)}catch{}};
 async function commit(descriptor,operations){localScope(descriptor);const start=clock(),taskId=uuid();let ok=false,reason=null;
  try{const entries=operations.map(op=>({...op,operationId:op.operationId??uuid(),createdAt:now()}));const result=await store.commit(descriptor,entries);ok=true;return result}catch(e){reason=e?.name==="QuotaExceededError"?"quota_exceeded":e?.name==="AbortError"?"aborted":"local_commit_failed";throw e}finally{log("local_commit",{chainId:taskId,taskId,ok,count:operations?.length??0,durationMs:Math.round(clock()-start),...(reason?{reason}:{})})}}
 const change=(descriptor,kind,container,id,action,value,options={})=>commit(descriptor,[{...options,kind,container,id,action,value}]).then(r=>r[0].row);
 return {commit,change,get:store.get,list:store.list,seed:store.seed,pending:store.pending,freezeBatch:store.freezeBatch,activeBatch:store.activeBatch,acknowledge:store.acknowledge,close:store.close};
}
// Activation is a release gate, not a user preference; no deferred writes before CP-06/07/08 integration.
export function localCommitEnabled(descriptor){return C.enabled&&descriptor?.provider===CORE.storageProvider.providers.cloud}
