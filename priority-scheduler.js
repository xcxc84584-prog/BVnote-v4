import {CORE} from "./linkcore.js?v=0075";
const P=CORE.performance;
// Priority scheduler. Lower priority numbers run first; foreground keeps one reserved slot.
export class PriorityScheduler {
 constructor(limit=P.parallel){if(!Number.isInteger(limit)||limit<1)throw RangeError("limit");this.limit=limit;this.active=0;this.background=0;this.jobs=new Map();this.queue=[];this.seq=0}
 configure(limit){if(!Number.isInteger(limit)||limit<1)throw RangeError("limit");this.limit=limit;this.drain()}
 submit(key,priority,run){if(!Number.isInteger(priority)||priority<P.priority.foreground||priority>P.priority.maintenance||typeof run!=="function")throw TypeError("job");const old=this.jobs.get(key);if(old){old.priority=Math.min(old.priority,priority);this.drain();return old.promise}let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});const job={key,priority,run,resolve,reject,promise,seq:++this.seq,controller:new AbortController(),started:false};this.jobs.set(key,job);this.queue.push(job);this.drain();return promise}
 promote(key,priority){const j=this.jobs.get(key);if(j&&Number.isInteger(priority)&&priority>=P.priority.foreground&&priority<=P.priority.maintenance){j.priority=Math.min(j.priority,priority);this.drain()}}
 cancel(key){const j=this.jobs.get(key);if(!j)return false;this.jobs.delete(key);j.controller.abort();j.reject(new DOMException("Cancelled","AbortError"));if(!j.started)this.queue=this.queue.filter(x=>x!==j);this.drain();return true}
 drain(){while(this.active<this.limit){this.queue.sort((a,b)=>a.priority-b.priority||a.seq-b.seq);const i=this.queue.findIndex(j=>j.priority<=P.priority.visible||this.limit===1||this.background<this.limit-1);if(i<0)return;const j=this.queue.splice(i,1)[0];j.started=true;const bg=j.priority>P.priority.visible;this.active++;if(bg)this.background++;Promise.resolve().then(()=>{if(j.controller.signal.aborted)throw new DOMException("Cancelled","AbortError");return j.run(j.controller.signal)}).then(j.resolve,j.reject).finally(()=>{this.active--;if(bg)this.background--;if(this.jobs.get(j.key)===j)this.jobs.delete(j.key);this.drain()})}}
}
export const resourceScheduler=new PriorityScheduler();
