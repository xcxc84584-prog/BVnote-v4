import {CORE} from "./linkcore.js?v=0059";
const P=CORE.performance;
import {RetentionCache} from "./retention-cache.js?v=0059";
export class ResourcePool {
 constructor({cacheKB=P.cacheKB,preloadKB=P.preloadKB,dispose=()=>{}}={}){this.preload=new RetentionCache({capacityKB:preloadKB,dispose});this.cache=new RetentionCache({capacityKB:cacheKB,dispose});this.reserved=0;this.generation=0;this.inflight=new Map()}
 async speculate(key,estimatedBytes,load){if(!Number.isSafeInteger(estimatedBytes)||estimatedBytes<0)throw RangeError("estimatedBytes");if(this.cache.entries.has(key)||this.preload.entries.has(key)||this.inflight.has(key))return false;if(this.preload.used+this.reserved+estimatedBytes>this.preload.capacity)return false;const g=this.generation;this.reserved+=estimatedBytes;this.inflight.set(key,g);try{const result=await load();if(g!==this.generation||this.cache.entries.has(key)||this.preload.entries.has(key)){this.preload.dispose(result.value,key);return false}if(!Number.isSafeInteger(result.bytes)||result.bytes<0||this.preload.used+this.reserved-estimatedBytes+result.bytes>this.preload.capacity){this.preload.dispose(result.value,key);return false}return this.preload.put(key,result.value,result.bytes,{view:false})}finally{if(g===this.generation){this.reserved-=estimatedBytes;this.inflight.delete(key)}}}
 consume(key){if(this.cache.entries.has(key)){this.cache.pin(key);return this.cache.get(key)}const e=this.preload.entries.get(key);if(!e)return undefined;this.preload.entries.delete(key);this.preload.used-=e.bytes;this.cache.put(key,e.value,e.bytes,{pin:true});return e.value}
 release(key){this.cache.unpin(key)}
 clear(){this.generation++;this.reserved=0;this.inflight.clear();this.cache.clear();this.preload.clear()}
}
export function preloadWindow(start,end,total,radius=P.preloadRadius,batch=P.batchSize){const left=Math.max(0,start-radius*batch),right=Math.min(total,end+radius*batch);return {visible:[start,end],before:[left,start],after:[end,right]}}
