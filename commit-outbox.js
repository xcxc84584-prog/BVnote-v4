import {CORE} from "./linkcore.js?v=0080";
import {createLocalStore} from "./local-store.js?v=0080";
const C=CORE.storageProvider.localCommit;
export function createCommitOutbox({store=createLocalStore(),record=()=>{},clock=()=>performance.now(),uuid=()=>crypto.randomUUID(),now=()=>new Date().toISOString()}={}){
 async function prepare(descriptor,{limit=C.maxOperations}={}){
  const start=clock();let batch=null,ok=false;
  try{batch=await store.freezeBatch(descriptor,{batchId:uuid(),createdAt:now(),limit});ok=true;return batch}
  finally{try{record("storage","commit_batch_prepare",{ok,batchId:batch?.batchId,count:batch?.sourceCount??0,commandCount:batch?.commandCount??0,durationMs:Math.round(clock()-start)})}catch{}}
 }
 return {prepare,active:store.activeBatch,pending:store.pending,acknowledge:store.acknowledge,close:store.close};
}
