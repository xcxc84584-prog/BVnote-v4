import {rootStorageIdentity} from "./storage-provider.js?v=0157";
import {CORE} from "./linkcore.js?v=0157";
const C=CORE.repositories.explorer;
const validId=id=>typeof id==="string"&&/^repo_[0-9a-f-]{36}$/.test(id);
export function indexRows(rows){
 if(!Array.isArray(rows)||rows.length>C.indexMaxRows)return null;
 const out=[],seen=new Set();
 for(const r of rows){
  if(!r||!validId(r.id)||seen.has(r.id)||typeof r.name!=="string"||!r.name||r.name.length>CORE.repositories.nameMax||typeof r.description!=="string"||r.description.length>CORE.repositories.descriptionMax||!CORE.repositories.icons.includes(r.icon)||typeof r.createdAt!=="string"||typeof r.updatedAt!=="string")return null;
  seen.add(r.id);out.push({id:r.id,name:r.name,description:r.description,icon:r.icon,createdAt:r.createdAt,updatedAt:r.updatedAt,hasAvatar:!!r.hasAvatar,avatar:null,...(r.repositoryType==="Map"?{repositoryType:"Map"}:{})});
 }
 return out;
}
function db(){return new Promise((resolve,reject)=>{if(!globalThis.indexedDB){reject(Error("unavailable"));return}const r=indexedDB.open(C.indexDb,C.indexSchema);r.onupgradeneeded=()=>{const s=r.result.objectStoreNames.contains(C.indexStore)?r.transaction.objectStore(C.indexStore):r.result.createObjectStore(C.indexStore,{keyPath:"key"});if(!s.indexNames.contains("owner"))s.createIndex("owner","owner")};let settled=false;const fail=e=>{if(settled)return;settled=true;clearTimeout(timer);reject(e)};const timer=setTimeout(()=>fail(Error('index_open_timeout')),C.indexTransactionTimeoutMs);r.onsuccess=()=>{if(settled){r.result.close();return}settled=true;clearTimeout(timer);resolve(r.result)};r.onerror=()=>fail(r.error);r.onblocked=()=>fail(Error('blocked'))})}
const keyFor=(owner,path)=>JSON.stringify([owner,path]);
async function transaction(mode,fn){const d=await db();try{return await new Promise((resolve,reject)=>{const tx=d.transaction(C.indexStore,mode),s=tx.objectStore(C.indexStore);let value;const timer=setTimeout(()=>{try{tx.abort()}catch{}reject(Error('index_transaction_timeout'))},C.indexTransactionTimeoutMs);const finish=(ok,v)=>{clearTimeout(timer);(ok?resolve:reject)(v)};tx.oncomplete=()=>finish(true,value);tx.onerror=()=>finish(false,tx.error);tx.onabort=()=>finish(false,tx.error);try{fn(s,v=>{value=v})}catch(e){try{tx.abort()}catch{}finish(false,e)}})}finally{d.close()}}
export async function readBranchIndex(root,owner,path){try{const data=await transaction("readonly",(s,done)=>{const r=s.get(keyFor(owner,path));r.onsuccess=()=>done(r.result)});if(!data||data.owner!==owner||data.path!==path||!Number.isFinite(data.ts)||data.ts>Date.now()||Date.now()-data.ts>C.indexMaxAgeMs||!root?.isSameEntry||(data.rootIdentity?data.rootIdentity!==rootStorageIdentity(root,owner):!await root.isSameEntry(data.root)))return null;return indexRows(data.rows)}catch{return null}}
export async function writeBranchIndex(root,owner,path,rows){try{const safe=indexRows(rows);if(!safe||!root?.isSameEntry)return false;const bytes=new TextEncoder().encode(JSON.stringify(safe)).length;if(bytes>C.indexMaxBytes)return false;const key=keyFor(owner,path),ts=Date.now();await transaction("readwrite",s=>{const req=s.index("owner").getAll(owner);req.onsuccess=()=>{let used=bytes,count=1;for(const old of req.result.filter(x=>x.key!==key).sort((a,b)=>b.ts-a.ts)){if(count>=C.indexMaxBranches||used+old.bytes>C.indexMaxBytes||ts-old.ts>C.indexMaxAgeMs)s.delete(old.key);else{used+=old.bytes;count++}}s.put({key,owner,path,...(root.ctx&&rootStorageIdentity(root,owner)===owner?{rootIdentity:owner}:{root}),rows:safe,bytes,ts})}});return true}catch{return false}}
export async function clearBranchIndex(owner){try{await transaction("readwrite",s=>{const r=s.index("owner").openKeyCursor(IDBKeyRange.only(owner));r.onsuccess=()=>{const c=r.result;if(c){s.delete(c.primaryKey);c.continue()}}});return true}catch{return false}}

export async function boundedIndexRead(promise){let timer;try{return await Promise.race([promise,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),C.indexReadBudgetMs)})])}catch{return null}finally{clearTimeout(timer)}}
export function invalidatedPath(path,parent,removed=[]){return path===parent||removed.some(id=>{const prefix=parent?parent+"/"+id:id;return path===prefix||path.startsWith(prefix+"/")})}
export async function invalidateBranchIndex(owner,parent,removed=[]){try{await transaction("readwrite",s=>{const r=s.index("owner").openCursor(IDBKeyRange.only(owner));r.onsuccess=()=>{const c=r.result;if(c){if(invalidatedPath(c.value.path,parent,removed))c.delete();c.continue()}}});return true}catch{return false}}
export async function purgeVisitorBranches(owner){
 if(!/^visitor:[0-9a-f-]{36}$/i.test(owner))throw Error("visitor_purge_owner");
 return transaction("readwrite",s=>{const r=s.openCursor();r.onsuccess=()=>{const c=r.result;if(!c)return;let match=c.value.owner===owner;try{match||=JSON.parse(c.value.owner)[0]===owner}catch{}if(match)c.delete();c.continue()}});
}
