import {localScope} from "./local-store.js?v=0079";
// Do not substitute an expiring localStorage lease: a throttled tab can outlive it.
export function createCommitLeader(descriptor,{locks=globalThis.navigator?.locks,signal}={}){
 const key="cluster-note-tsac-commit:"+localScope(descriptor);let active=null;
 function run(fn){if(active)return active;if(!locks?.request)return Promise.resolve({blocked:true,reason:"commit_lock_unavailable"});
  active=locks.request(key,{mode:"exclusive",ifAvailable:true,...(signal?{signal}:{})},lock=>{signal?.throwIfAborted();return lock?fn():{skipped:true,reason:"commit_leader_busy"}}).finally(()=>{active=null});return active}
 return {run};
}
