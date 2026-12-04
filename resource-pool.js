import {CORE} from "./linkcore.js?v=0087";
import {RetentionCache} from "./retention-cache.js?v=0087";
const P=CORE.performance;
export class ResourcePool {
 constructor({cacheKB=P.cacheKB,preloadKB=P.preloadKB,seconds=P.retentionSeconds,timeWeight=P.timeWeight,clock=()=>performance.now(),dispose=()=>{}}={}){this.preload=new RetentionCache({capacityKB:preloadKB,seconds,timeWeight,clock,dispose});this.cache=new RetentionCache({capacityKB:cacheKB,seconds,timeWeight,clock,dispose});this.protected=new Set();this.reserved=0;this.generation=0;this.inflight=new Map()}
 configure({cacheKB,preloadKB,retentionSeconds,timeWeight}){for(const [pool,capacityKB] of [[this.cache,cacheKB],[this.preload,preloadKB]])pool.configure({capacityKB,seconds:retentionSeconds,timeWeight},{defer:true});return this.trim()}
 protect(keys){this.protected=new Set(keys)}
 protectKey(key){this.protected.add(key)}
 trim(){return this.cache.trim(this.protected)+this.preload.trim()}
 has(key){return this.cache.has(key)||this.preload.has(key)}
 // Transfer ownership without invoking a disposer during promotion.
 promote(key,{pin=false,protect=false}={}){if(this.cache.has(key)){if(pin)this.cache.pin(key);if(protect)this.protectKey(key);return this.cache.get(key)}const e=this.preload.take(key);if(!e)return undefined;if(protect)this.protectKey(key);this.cache.put(key,e.value,e.bytes,{pin,defer:true});this.trim();return e.value}
 get(key,{view=true,protect=false}={}){if(!view)return this.cache.has(key)?this.cache.peek(key):this.preload.peek(key);return this.promote(key,{protect})}
 store(key,value,bytes,{view=true}={}){if(!Number.isSafeInteger(bytes)||bytes<0)throw RangeError("bytes");if(this.cache.has(key))return 0;if(this.preload.has(key)){if(!view)return 0;const e=this.preload.take(key);if(e.value!==value)this.preload.dispose(e.value,key)}const target=view?this.cache:this.preload;target.put(key,value,bytes,{view,defer:true});return this.trim()}
 async speculate(key,estimatedBytes,load){if(!Number.isSafeInteger(estimatedBytes)||estimatedBytes<0)throw RangeError("estimatedBytes");if(this.has(key)||this.inflight.has(key))return false;if(this.preload.used+this.reserved+estimatedBytes>this.preload.capacity)return false;const g=this.generation;this.reserved+=estimatedBytes;this.inflight.set(key,g);try{const result=await load();if(g!==this.generation||this.has(key)){if(!this.cache.has(key)||this.cache.peek(key)!==result.value)if(!this.preload.has(key)||this.preload.peek(key)!==result.value)this.preload.dispose(result.value,key);return false}if(!Number.isSafeInteger(result.bytes)||result.bytes<0||this.preload.used+this.reserved-estimatedBytes+result.bytes>this.preload.capacity){this.preload.dispose(result.value,key);return false}this.store(key,result.value,result.bytes,{view:false});return this.preload.has(key)}finally{if(g===this.generation){this.reserved-=estimatedBytes;this.inflight.delete(key)}}}
 consume(key){return this.promote(key,{pin:true})}
 release(key){this.cache.unpin(key,this.protected)}
 remove(key){this.protected.delete(key);this.cache.remove(key,{force:true});this.preload.remove(key,{force:true})}
 clear(){this.generation++;this.reserved=0;this.inflight.clear();this.cache.clear();this.preload.clear();this.protected.clear()}
}
export function preloadWindow(start,end,total,radius=P.preloadRadius,batch=P.batchSize){const left=Math.max(0,start-radius*batch),right=Math.min(total,end+radius*batch);return {visible:[start,end],before:[left,start],after:[end,right]}}
