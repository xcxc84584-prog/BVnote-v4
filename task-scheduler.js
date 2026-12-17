export async function pool(items,limit,fn){const results=new Array(items.length);let next=0;await Promise.all(Array.from({length:Math.min(items.length,Math.max(1,limit))},async()=>{while(next<items.length){const i=next++;try{results[i]={status:"fulfilled",value:await fn(items[i],i)}}catch(reason){results[i]={status:"rejected",reason}}}}));return results}
// Fair reader/writer gate, with cross-tab Web Locks when available.
let activeReaders=0,activeWriter=false;
const structuralQueue=[];
function drainStructure(){
 if(activeWriter)return;
 while(structuralQueue.length){
  const j=structuralQueue[0];
  if(j.write&&activeReaders)return;
  structuralQueue.shift();
  if(j.write)activeWriter=true;else activeReaders++;
  Promise.resolve().then(()=>globalThis.navigator?.locks?.request?navigator.locks.request("cluster-note-repository-structure",{mode:j.write?"exclusive":"shared"},async()=>j.fn()):j.fn()).then(j.resolve,j.reject).finally(()=>{if(j.write)activeWriter=false;else activeReaders--;drainStructure()});
  if(j.write)return;
 }
}
function structure(fn,write){return new Promise((resolve,reject)=>{structuralQueue.push({fn,write,resolve,reject});drainStructure()})}
export const structuralLock=fn=>structure(fn,true);
export const structuralReadLock=fn=>structure(fn,false);
export function errorCode(e){const name=e?.name;return ["NotAllowedError","NotFoundError","InvalidModificationError","NoModificationAllowedError","SecurityError","AbortError","TypeError","QuotaExceededError","UnknownError","OperationError","NotSupportedError","DeleteVerificationError","InvalidStateError"].includes(name)?name:["mismatch","manageOrderChanged","repoInvalid"].includes(e?.message)?e.message:"UnknownError"}

const nodeTails=new Map();
export function repositoryLock(owner,id,fn){const key="cluster-note-node:"+owner+":"+id;const previous=nodeTails.get(key)||Promise.resolve();const job=previous.catch(()=>{}).then(()=>globalThis.navigator?.locks?.request?navigator.locks.request(key,async()=>fn()):fn());const tail=job.catch(()=>{});nodeTails.set(key,tail);tail.finally(()=>{if(nodeTails.get(key)===tail)nodeTails.delete(key)});return job}
