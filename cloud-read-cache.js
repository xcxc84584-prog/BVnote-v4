// Per-context, bounded advisory cache. Never use cached metadata for version checks.
export class CloudReadCache {
 constructor({ttlMs,maxEntries,clock=()=>performance.now()}){this.ttlMs=ttlMs;this.maxEntries=maxEntries;this.clock=clock;this.rows=new Map();this.epoch=0}
 get(key){const entry=this.rows.get(key);if(!entry)return undefined;if(this.clock()>=entry.expires){this.rows.delete(key);return undefined}this.rows.delete(key);this.rows.set(key,entry);return entry.value}
 put(key,value,epoch=this.epoch){if(epoch!==this.epoch)return;this.rows.delete(key);this.rows.set(key,{value,expires:this.clock()+this.ttlMs});while(this.rows.size>this.maxEntries)this.rows.delete(this.rows.keys().next().value)}
 clear(){this.epoch++;this.rows.clear()}
}
