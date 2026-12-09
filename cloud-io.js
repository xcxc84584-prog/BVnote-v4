import {CORE} from "./linkcore.js?v=0121";
import {PriorityScheduler} from "./priority-scheduler.js?v=0121";
const C=CORE.storageProvider.io,Q=CORE.performance.priority;
const abortError=()=>new DOMException("Cancelled","AbortError");
// Shared requests are scoped to one owner-bound transport. Subscribers cancel independently.
export function createCloudIO(send,{signal,record=()=>{},batch=false,readOperations=C.batchOperations}={}){
 const scheduler=new PriorityScheduler(C.parallel),inflight=new Map();let queue=[],timer=null,seq=0,epoch=0,batchAvailable=batch;
 const log=(event,detail)=>{try{record("storage",event,detail)}catch{}};
 const read=op=>readOperations.includes(op);
 function direct(op,body,priority,options){return scheduler.submit(++seq,priority,s=>{signal?.throwIfAborted();s.throwIfAborted();return send(op,body,options)})}
 async function flush(){clearTimeout(timer);timer=null;const group=queue.splice(0,C.batchMax);if(queue.length)timer=setTimeout(flush,C.batchDelayMs);if(!group.length)return;
  try{signal?.throwIfAborted();if(!batchAvailable||group.length===1){await Promise.all(group.map(async j=>{try{j.resolve(await direct(j.op,j.body,j.priority))}catch(e){j.reject(e)}}));return}
   let r;try{r=await direct("batch",{requests:group.map(j=>({op:j.op,body:j.body}))},Math.min(...group.map(j=>j.priority)))}catch(e){if(e.message!=="unknown_operation")throw e;batchAvailable=false;await Promise.all(group.map(async j=>{try{j.resolve(await direct(j.op,j.body,j.priority))}catch(err){j.reject(err)}}));return}
   if(!Array.isArray(r.results)||r.results.length!==group.length)throw new DOMException("invalid_batch","DataError");log("cloud_batch_read",{count:group.length,ok:true});group.forEach((j,i)=>{const item=r.results[i];if(item?.data?.ok===true&&item.status<400)j.resolve(item.data);else{const e=new Error(item?.data?.error||"cloud_request_failed");e.status=item?.status;j.reject(e)}});
  }catch(e){group.forEach(j=>j.reject(e))}
 }
 function enqueue(op,body,priority){if(!batchAvailable||!C.batchOperations.includes(op))return direct(op,body,priority);return new Promise((resolve,reject)=>{queue.push({op,body,priority,resolve,reject});if(queue.length>=C.batchMax)void flush();else if(timer===null)timer=setTimeout(flush,C.batchDelayMs)})}
 function subscribe(entry,subscriber){if(!subscriber)return entry.promise;return new Promise((resolve,reject)=>{if(subscriber.aborted){reject(abortError());return}const cancel=()=>reject(abortError());subscriber.addEventListener("abort",cancel,{once:true});entry.promise.then(resolve,reject).finally(()=>subscriber.removeEventListener("abort",cancel))})}
 return function request(op,body={},options={}){if(signal?.aborted||options.signal?.aborted)return Promise.reject(abortError());const priority=options.priority??(read(op)?Q.visible:Q.foreground);if(options.chainId&&read(op))return direct(op,body,priority,options);if(!read(op)){epoch++;return direct(op,body,priority,options).finally(()=>{epoch++})}const key=JSON.stringify([epoch,op,Object.entries(body).sort(([a],[b])=>a.localeCompare(b))]);let entry=inflight.get(key);if(entry){log("cloud_request_dedup",{ok:true});return subscribe(entry,options.signal)}
 entry={promise:enqueue(op,body,priority)};inflight.set(key,entry);const cleanup=()=>{if(inflight.get(key)===entry)inflight.delete(key)};entry.promise.then(cleanup,cleanup);return subscribe(entry,options.signal)}
}
