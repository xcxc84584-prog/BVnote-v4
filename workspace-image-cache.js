import {ResourcePool} from "./resource-pool.js?v=0114";
export class WorkspaceImageCache {
 constructor(config,clock=()=>performance.now()){this.owner=null;this.scope=null;this.config=config;this.pool=new ResourcePool({clock});this.configure(config)}
 get cache(){return this.pool.cache}
 get preload(){return this.pool.preload}
 configure(config){this.config=config;return this.pool.configure(config)}
 enter(owner,scope){if(this.owner!==owner)this.clear();this.owner=owner;this.scope=scope;this.protect([]);this.trim()}
 key(id){return JSON.stringify([this.scope,id])}
 protectOne(id){this.pool.protectKey(this.key(id))}
 get(id,view=true){return this.pool.get(this.key(id),{view,protect:view})}
 store(id,file,view){return this.pool.store(this.key(id),file,file.size,{view})}
 protect(ids){this.pool.protect(ids.map(id=>this.key(id)))}
 trim(){return this.pool.trim()}
 remove(id){this.pool.remove(this.key(id))}
 clear(){this.pool.clear();this.owner=null;this.scope=null}
}
