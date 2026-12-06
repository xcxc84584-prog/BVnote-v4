import {CORE} from "./linkcore.js?v=0111";
const P=CORE.performance,Q=P.priority;
// Each bucket is an insertion-ordered Map. New jobs append in O(1); promotions
// preserve original submission order by inserting before newer sequence numbers.
export class PriorityScheduler {
 constructor(limit=P.parallel){if(!Number.isInteger(limit)||limit<1)throw RangeError("limit");this.limit=limit;this.active=0;this.background=0;this.jobs=new Map();this.buckets=Array.from({length:Q.maintenance-Q.foreground+1},()=>new Map());this.seq=0}
 bucket(priority){return this.buckets[priority-Q.foreground]}
 valid(priority){return Number.isInteger(priority)&&priority>=Q.foreground&&priority<=Q.maintenance}
 configure(limit){if(!Number.isInteger(limit)||limit<1)throw RangeError("limit");this.limit=limit;this.drain()}
 submit(key,priority,run){if(!this.valid(priority)||typeof run!=="function")throw TypeError("job");const old=this.jobs.get(key);if(old){this.raise(old,priority);this.drain();return old.promise}let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});const job={key,priority,run,resolve,reject,promise,seq:++this.seq,controller:new AbortController(),started:false};this.jobs.set(key,job);this.bucket(priority).set(key,job);this.drain();return promise}
 raise(job,priority){if(priority>=job.priority)return;if(job.started){job.priority=priority;return}this.bucket(job.priority).delete(job.key);job.priority=priority;const bucket=this.bucket(priority),tail=[];for(const [key,next] of bucket)if(next.seq>job.seq)tail.push([key,next]);for(const [key] of tail)bucket.delete(key);bucket.set(job.key,job);for(const [key,next] of tail)bucket.set(key,next)}
 promote(key,priority){const j=this.jobs.get(key);if(j&&this.valid(priority)){this.raise(j,priority);this.drain()}}
 cancel(key){const j=this.jobs.get(key);if(!j)return false;this.jobs.delete(key);if(!j.started)this.bucket(j.priority).delete(key);j.controller.abort();j.reject(new DOMException("Cancelled","AbortError"));this.drain();return true}
 next(){for(let priority=Q.foreground;priority<=Q.maintenance;priority++){if(priority>Q.visible&&this.limit!==1&&this.background>=this.limit-1)return null;const bucket=this.bucket(priority),job=bucket.values().next().value;if(job){bucket.delete(job.key);return job}}return null}
 drain(){while(this.active<this.limit){const j=this.next();if(!j)return;j.started=true;const bg=j.priority>Q.visible;this.active++;if(bg)this.background++;Promise.resolve().then(()=>{if(j.controller.signal.aborted)throw new DOMException("Cancelled","AbortError");return j.run(j.controller.signal)}).then(j.resolve,j.reject).finally(()=>{this.active--;if(bg)this.background--;if(this.jobs.get(j.key)===j)this.jobs.delete(j.key);this.drain()})}}
}
export const resourceScheduler=new PriorityScheduler();
