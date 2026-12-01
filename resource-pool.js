import {RetentionCache} from "./retention-cache.js";
export class ResourcePool {
 constructor({cacheKB=65536,preloadKB=16384,dispose=()=>{}}={}){this.preload=new RetentionCache({capacityKB:preloadKB,dispose});this.cache=new RetentionCache({capacityKB:cacheKB,dispose});this.reserved=0;this.generation=0}
 async speculate(key,estimatedBytes,load){if(!Number.isSafeInteger(estimatedBytes)||estimatedBytes<0)throw RangeError("estimatedBytes");if(this.cache.entries.has(key)||this.preload.entries.has(key))return false;if(this.preload.used+this.reserved+estimatedBytes>this.preload.capacity)return false;const g=this.generation;this.reserved+=estimatedBytes;try{const result=await load();if(g!==this.generation||this.cache.entries.has(key)||this.preload.entries.has(key)){this.preload.dispose(result.value,key);return false}return this.preload.put(key,result.value,result.bytes,{view:false})}finally{if(g===this.generation)this.reserved-=estimatedBytes}}
 consume(key){if(this.cache.entries.has(key)){this.cache.pin(key);return this.cache.get(key)}const e=this.preload.entries.get(key);if(!e)return undefined;this.preload.entries.delete(key);this.preload.used-=e.bytes;this.cache.put(key,e.value,e.bytes,{pin:true});return e.value}
 release(key){this.cache.unpin(key)}
 clear(){this.generation++;this.reserved=0;this.cache.clear();this.preload.clear()}
}
export function preloadWindow(start,end,total,radius=1,batch=30){const left=Math.max(0,start-radius*batch),right=Math.min(total,end+radius*batch);return {visible:[start,end],before:[left,start],after:[end,right]}}
