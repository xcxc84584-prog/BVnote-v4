import {RetentionCache} from "./retention-cache.js?v=0068";
export class WorkspaceImageCache {
 constructor(config,clock=()=>performance.now()){this.clock=clock;this.owner=null;this.scope=null;this.config=config;this.cache=new RetentionCache({clock});this.preload=new RetentionCache({clock});this.protected=new Set();this.configure(config)}
 configure(config){this.config=config;for(const [pool,capacityKB] of [[this.cache,config.cacheKB],[this.preload,config.preloadKB]]){pool.capacity=capacityKB*1024;pool.seconds=config.retentionSeconds;pool.timeWeight=config.timeWeight}return this.trim()}
 enter(owner,scope){if(this.owner!==owner)this.clear();this.owner=owner;this.scope=scope;this.protected.clear();this.trim()}
 key(id){return JSON.stringify([this.scope,id])}
 get(id,view=true){const k=this.key(id);if(this.cache.entries.has(k)){if(view)this.protected.add(k);return this.cache.get(k,{view})}const e=this.preload.entries.get(k);if(!e)return undefined;if(!view)return e.value;this.protected.add(k);this.preload.remove(k);this.store(id,e.value,true);return e.value}
 store(id,file,view){const k=this.key(id),pool=view?this.cache:this.preload;if(view)this.preload.remove(k);if(pool.entries.has(k))return;const e={value:file,bytes:file.size,last:view?this.clock():-Infinity,sequence:view?++pool.sequence:0,pins:0};pool.entries.set(k,e);pool.used+=e.bytes;return this.trim()}
 protect(ids){this.protected=new Set(ids.map(id=>this.key(id)))}
 trim(){return this.cache.trim(this.protected)+this.preload.trim()}
 remove(id){const k=this.key(id);this.cache.remove(k,{force:true});this.preload.remove(k,{force:true})}
 clear(){this.cache.clear();this.preload.clear();this.protected.clear();this.owner=null;this.scope=null}
}
