// JSON snapshots: arrays (including order) and scalar fields are atomic.
const plain=v=>v!==null&&typeof v==="object"&&Object.getPrototypeOf(v)===Object.prototype;
export function sameValue(a,b){if(Object.is(a,b))return true;if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((x,i)=>sameValue(x,b[i]));if(plain(a)&&plain(b)){const k=Object.keys(a);return k.length===Object.keys(b).length&&k.every(x=>Object.hasOwn(b,x)&&sameValue(a[x],b[x]))}return false}
export function mergeThreeWay(base,local,remote){
 if(sameValue(local,remote))return {ok:true,value:structuredClone(local)};
 if(sameValue(base,local))return {ok:true,value:structuredClone(remote)};
 if(sameValue(base,remote))return {ok:true,value:structuredClone(local)};
 if(!plain(base)||!plain(local)||!plain(remote))return {ok:false,reason:"concurrent_change"};
 const entries=[],conflicts=[];for(const key of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
  const b=Object.hasOwn(base,key)?base[key]:undefined,l=Object.hasOwn(local,key)?local[key]:undefined,r=Object.hasOwn(remote,key)?remote[key]:undefined;
  if(sameValue(l,r)||sameValue(b,r)){if(l!==undefined)entries.push([key,structuredClone(l)])}
  else if(sameValue(b,l)){if(r!==undefined)entries.push([key,structuredClone(r)])}
  else conflicts.push(key);
 }
 return conflicts.length?{ok:false,reason:"concurrent_field_change",fields:conflicts}:{ok:true,value:Object.fromEntries(entries)};
}
// Replay only unsent full-snapshot updates. Frozen, creates, deletes and moves are preserved for explicit resolution.
export function rebaseUpdates(row,ops,remote){
 if(!Object.hasOwn(row,"baseValue")||row.baseDeleted||row.deleted||remote.deleted||!ops.length||ops.some(x=>x.status!=="pending"||x.action!=="update"))return {ok:false,reason:"unsafe_rebase"};
 let before=row.baseValue,after=remote.value;const rewritten=[];
 for(const op of ops){const merged=mergeThreeWay(before,op.payload,after);if(!merged.ok)return merged;before=op.payload;after=merged.value;rewritten.push({...op,payload:after,baseVersion:remote.version})}
 return {ok:true,value:after,operations:rewritten};
}
