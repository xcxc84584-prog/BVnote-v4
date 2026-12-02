import {CORE} from "./linkcore.js?v=0075";
const P=CORE.performance;
// Account-scoped resource pool. Visibility pins override the eviction score.
export class RetentionCache {
 constructor({capacityKB=P.cacheKB,seconds=P.retentionSeconds,timeWeight=P.timeWeight,clock=()=>performance.now(),dispose=()=>{}}={}){this.clock=clock;this.dispose=dispose;this.entries=new Map();this.used=0;this.sequence=0;this.configure({capacityKB,seconds,timeWeight})}
 configure({capacityKB=this.capacity/1024,seconds=this.seconds,timeWeight=this.timeWeight}={},{defer=false,protectedKeys}={}){if(!Number.isFinite(capacityKB)||capacityKB<0||!Number.isFinite(seconds)||seconds<=0||!Number.isFinite(timeWeight)||timeWeight<0||timeWeight>1)throw RangeError("cache config");this.capacity=Math.floor(capacityKB*1024);this.seconds=seconds;this.timeWeight=timeWeight;return defer?0:this.trim(protectedKeys)}
 has(key){return this.entries.has(key)}
 peek(key){return this.entries.get(key)?.value}
 get(key,{view=true}={}){const e=this.entries.get(key);if(!e)return undefined;if(view)this.touch(key);return e.value}
 touch(key){const e=this.entries.get(key);if(!e)return false;e.last=this.clock();e.sequence=++this.sequence;this.entries.delete(key);this.entries.set(key,e);return true}
 put(key,value,bytes,{pin=false,view=true,defer=false,protectedKeys}={}){if(!Number.isSafeInteger(bytes)||bytes<0)throw RangeError("bytes");const old=this.entries.get(key);if(old){if(old.value!==value&&old.pins)throw Error("pinned replacement");this.used-=old.bytes;this.entries.delete(key);if(old.value!==value)this.dispose(old.value,key)}const e={value,bytes,last:view?this.clock():-Infinity,sequence:view?++this.sequence:0,pins:(old?.pins||0)+(pin?1:0)};this.entries.set(key,e);this.used+=bytes;if(!defer)this.trim(protectedKeys);return this.entries.has(key)}
 pin(key){const e=this.entries.get(key);if(!e)return false;e.pins++;return true}
 unpin(key){const e=this.entries.get(key);if(!e)return;if(e.pins)e.pins--;this.trim()}
 take(key,{force=false}={}){const e=this.entries.get(key);if(!e||e.pins&&!force)return null;this.entries.delete(key);this.used-=e.bytes;return e}
 remove(key,options){const e=this.take(key,options);if(!e)return false;this.dispose(e.value,key);return true}
 trim(protectedKeys=new Set()){if(this.used<=this.capacity)return 0;const now=this.clock(),all=[...this.entries].sort((a,b)=>a[1].sequence-b[1].sequence),n=all.length;const ranked=all.map(([key,e],i)=>({key,e,remaining:Math.max(0,1-(now-e.last)/(this.seconds*1000)),rank:n===1?1:i/(n-1)})).filter(x=>!x.e.pins&&!protectedKeys.has(x.key));ranked.sort((a,b)=>(a.remaining>0)-(b.remaining>0)||(this.timeWeight*(a.remaining-b.remaining)+(1-this.timeWeight)*(a.rank-b.rank))||a.e.sequence-b.e.sequence);let removed=0;for(const r of ranked){if(this.used<=this.capacity)break;if(this.remove(r.key))removed++}return removed}
 clear(){for(const k of [...this.entries.keys()])this.remove(k,{force:true});this.sequence=0}
}
