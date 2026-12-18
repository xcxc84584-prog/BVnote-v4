import {CORE} from "./linkcore.js?v=0159";
const C=CORE.repositories.tableDirectory;
const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
const range=(owner,path)=>IDBKeyRange.bound([owner,path,0],[owner,path,Number.MAX_SAFE_INTEGER]);
const branchKey=(owner,path)=>[owner,path];
const childPath=(path,id)=>path?path+"/"+id:id;
const normalized=s=>s.normalize("NFKC").toLowerCase();
const notify=(owner,invalid=false,localOnly=false)=>{const detail={owner,invalid};if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent(C.events.change,{detail}));if(!localOnly&&typeof window!=="undefined"&&typeof BroadcastChannel!=="undefined"){try{const c=new BroadcastChannel(C.channel);try{c.postMessage(detail)}finally{c.close()}}catch{}}};
function db(){return new Promise((resolve,reject)=>{
 if(!globalThis.indexedDB){reject(Error("index_unavailable"));return}
 const r=indexedDB.open(C.db,C.schema);let settled=false;
 const fail=e=>{if(settled)return;settled=true;clearTimeout(timer);reject(e||Error("index_unavailable"))};
 const timer=setTimeout(()=>fail(Error("index_open_timeout")),C.openTimeoutMs);
 r.onupgradeneeded=()=>{const d=r.result,s=d.objectStoreNames.contains(C.rows)?r.transaction.objectStore(C.rows):d.createObjectStore(C.rows,{keyPath:["owner","path","rank"]});if(!s.indexNames.contains("node"))s.createIndex("node",["owner","path","id"],{unique:true});if(!s.indexNames.contains("id"))s.createIndex("id",["owner","id"]);if(!s.indexNames.contains("name"))s.createIndex("name",["owner","path","name","rank"]);if(!d.objectStoreNames.contains(C.branches))d.createObjectStore(C.branches,{keyPath:["owner","path"]});if(!d.objectStoreNames.contains(C.state))d.createObjectStore(C.state,{keyPath:"owner"})};
 r.onsuccess=()=>{if(settled){r.result.close();return}settled=true;clearTimeout(timer);r.result.onversionchange=()=>r.result.close();resolve(r.result)};r.onerror=()=>fail(r.error);r.onblocked=()=>fail(Error("index_blocked"))
})}
async function tx(stores,mode,fn){const d=await db();try{
 const t=d.transaction(stores,mode);let timer;const done=new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onabort=()=>reject(t.error||Error("index_aborted"));t.onerror=()=>reject(t.error);timer=setTimeout(()=>{try{t.abort()}catch{}reject(Error("index_transaction_timeout"))},C.transactionTimeoutMs)});
 // The request and transaction can reject at different times. Attach the
 // handler immediately, including for a failed request during the callback.
 done.catch(()=>{});try{const v=await fn(t);await done;return v}catch(e){try{t.abort()}catch{}await done.catch(()=>{});throw e}finally{clearTimeout(timer)}
}finally{d.close()}}
const all=[C.rows,C.branches,C.state];
function safeRow(owner,path,rank,r,count=0){const {id,name,description,icon,createdAt,updatedAt,hasAvatar,repositoryType}=r;return {owner,path,rank,id,name:normalized(name),json:JSON.stringify({id,name,description,icon,createdAt,updatedAt,hasAvatar:!!hasAvatar,...(repositoryType?{repositoryType}:{}),childCount:count})}}
const decode=r=>{if(!r)return null;let row;try{row=JSON.parse(r.json)}catch{throw Error("index_corrupt_row")}if(!row||row.id!==r.id||typeof row.name!=="string"||!Number.isSafeInteger(row.childCount)||row.childCount<0)throw Error("index_corrupt_row");return row};
const byId=async(s,owner,id,path)=>{if(path!==undefined)return request(s.index("node").get([owner,path,id]));const matches=await request(s.index("id").getAll([owner,id],2));return matches.length===1?matches[0]:null};
const parentPath=path=>path.slice(0,Math.max(0,path.lastIndexOf("/")));
// A per-owner, session-only index is used only if the derived IndexedDB cache
// fails. It never writes authoritative storage, and all mutations still pass
// the ordinary repository authorization and revision checks.
const volatile=new Map();
export const isVolatileDirectory=owner=>volatile.has(owner);
export function activateVolatileDirectory(owner){if(!volatile.has(owner))volatile.set(owner,{ready:false,mutation:crypto.randomUUID(),active:null,build:null,revision:null})}
const memory=owner=>volatile.get(owner);
export function invalidateVolatileDirectory(owner){const m=memory(owner);if(m){m.ready=false;m.mutation=crypto.randomUUID()}}
function memoryRows(state,path){return state.active?.get(path)||[]}
function memoryReady(owner,revision){const s=memory(owner);if(!s?.ready||revision!==undefined&&s.revision!==revision)throw Error(revision!==undefined?"manageOrderChanged":"index_not_ready");return s}
function memoryBuildBranch(s,path,rows){const branch=s.build.rows;branch.set(path,rows.map((r,i)=>{const previous=branch.get(childPath(path,r.id));return decode(safeRow("memory",path,i,r,previous?.length||0))}));if(path){const p=branch.get(parentPath(path)),node=p?.find(r=>r.id===path.split("/").at(-1));if(node)node.childCount=rows.length}}

const branch=(s,owner,path)=>request(s.get(branchKey(owner,path)));
const setBranch=(s,owner,path,count)=>s.put({owner,path,count});
function deleteRange(s,key){return request(s.delete(key))}
// Check only the already published root ID keys, not individual JSON manifests.
export async function directoryRootMatches(owner,ids){if(memory(owner)){const s=memory(owner),rows=memoryRows(s,"");return s.ready&&rows.length===ids.size&&rows.every(r=>ids.has(r.id))}try{return await tx(all,"readonly",async t=>{
 const state=await request(t.objectStore(C.state).get(owner));if(!state?.ready)return false;
 const s=t.objectStore(C.rows),key=physical(owner,state.active),actual=await request(s.getAll(range(key,"")));
 return actual.length===ids.size&&actual.every(row=>ids.has(row.id));
})}catch{return false}}
export async function directoryReady(owner,sourceToken){if(memory(owner)){const m=memory(owner);return m.ready&&(sourceToken===undefined||m.sourceToken===sourceToken)}return tx(all,"readonly",async t=>{const s=await stateOf(t,owner);if(!s?.ready||(sourceToken!==undefined&&(s.sourceToken??null)!==sourceToken)||typeof s.active!=="string"||!s.active)return false;const key=physical(owner,s.active),b=await branch(t.objectStore(C.branches),key,"");if(!Number.isSafeInteger(b?.count)||b.count<0)return false;const rows=t.objectStore(C.rows);if(await request(rows.count(range(key,"")))!==b.count)return false;if(b.count){try{if(!decode(await request(rows.get([key,"",0])))||!decode(await request(rows.get([key,"",b.count-1]))))return false}catch(e){if(e.message==="index_corrupt_row")return false;throw e}}return true})}
// Physical generation keys are arrays, distinct from legacy string account keys.
const physical=(owner,generation)=>generation?[owner,generation]:owner;
const stateOf=(t,owner)=>request(t.objectStore(C.state).get(owner));
const freshState=owner=>({owner,ready:false,mutation:crypto.randomUUID()});
const eraseGeneration=async(t,owner,generation)=>{const key=physical(owner,generation);for(const store of [C.rows,C.branches])await deleteRange(t.objectStore(store),IDBKeyRange.bound([key],[key,[]]))};
export async function startDirectoryBuild(owner){const m=memory(owner);if(m){const id=crypto.randomUUID();m.build={id,base:m.mutation,rows:new Map()};return id}return tx(all,"readwrite",async t=>{
 const s=await stateOf(t,owner)||freshState(owner);
 // Recover abandoned staging data, never remove the published generation.
 if(s.build)await eraseGeneration(t,owner,s.build.id);for(const retired of s.retired||[])if((s.active??null)!==retired)await eraseGeneration(t,owner,retired);delete s.retired;
 const id=crypto.randomUUID();s.mutation??=crypto.randomUUID();s.build={id,base:s.mutation};t.objectStore(C.state).put(s);return id
})}
export async function finishDirectoryBuild(owner,generation,sourceToken=null){const m=memory(owner);if(m){if(!m.build||(generation&&m.build.id!==generation)||m.build.base!==m.mutation)throw Error("index_build_changed");m.active=m.build.rows;m.build=null;m.ready=true;m.sourceToken=sourceToken;m.revision=crypto.randomUUID();notify(owner,false,true);return {generation:null}}const retired=await tx(all,"readwrite",async t=>{
 const s=await stateOf(t,owner),build=s?.build;if(!build||generation&&build.id!==generation||build.base!==s.mutation)throw Error("index_build_changed");
 const previous=s.active??null;s.retired=[...new Set([...(s.retired||[]),previous])];s.active=build.id;s.ready=true;s.sourceToken=sourceToken;s.revision=crypto.randomUUID();delete s.build;t.objectStore(C.state).put(s);return {generation:previous}
});notify(owner);return retired}
export async function discardDirectoryBuild(owner,generation){const m=memory(owner);if(m){if(m.build?.id===generation)m.build=null;return}await tx(all,"readwrite",async t=>{const s=await stateOf(t,owner);if(s?.build?.id!==generation)return;await eraseGeneration(t,owner,generation);delete s.build;t.objectStore(C.state).put(s)})}
export async function reclaimDirectoryGeneration(owner,generation){if(memory(owner))return;await tx(all,"readwrite",async t=>{const s=await stateOf(t,owner);if((s?.active??null)===generation||s?.build?.id===generation)return;await eraseGeneration(t,owner,generation);if(s?.retired?.includes(generation)){s.retired=s.retired.filter(x=>x!==generation);t.objectStore(C.state).put(s)}})}
async function putBranch(t,owner,path,rows){const s=t.objectStore(C.rows),b=t.objectStore(C.branches);await deleteRange(s,range(owner,path));for(let i=0;i<rows.length;i++)s.put(safeRow(owner,path,i,rows[i]));setBranch(b,owner,path,rows.length);if(path){const parent=await byId(s,owner,path.split("/").at(-1),parentPath(path));if(parent)s.put(safeRow(owner,parent.path,parent.rank,decode(parent),rows.length))}}
export async function writeDirectoryBranch(owner,path,rows){return writeDirectoryBuildBatch(owner,[{path,rows}])}
export async function writeDirectoryBuildBatch(owner,branches,generation){if(!branches.length)return;const m=memory(owner);if(m){if(!m.build||generation&&m.build.id!==generation)throw Error("index_build_changed");for(const {path,rows} of branches)memoryBuildBranch(m,path,rows);return}await tx(all,"readwrite",async t=>{const s=await stateOf(t,owner),build=s?.build;if(!build||generation&&build.id!==generation)throw Error("index_build_changed");for(const {path,rows} of branches)await putBranch(t,physical(owner,build.id),path,rows)})}
export async function invalidateDirectory(owner){const m=memory(owner);if(m){invalidateVolatileDirectory(owner);notify(owner,true);return}await tx([C.state],"readwrite",async t=>{const s=await stateOf(t,owner)||freshState(owner);s.ready=false;s.mutation=crypto.randomUUID();t.objectStore(C.state).put(s)});notify(owner,true)}
export async function directoryNode(owner,id,path){const m=memory(owner);if(m){if(!m.ready)return null;const matches=path===undefined?[...m.active.values()].flat().filter(r=>r.id===id):memoryRows(m,path).filter(r=>r.id===id);return matches.length===1?{...matches[0]}:null}return tx([C.rows,C.state],"readonly",async t=>{const s=await stateOf(t,owner);if(!s?.ready)return null;return decode(await byId(t.objectStore(C.rows),physical(owner,s.active),id,path))})}
function cursorPage(source,key,offset,limit){return new Promise((resolve,reject)=>{const out=[],r=source.openCursor(key);let skip=offset;r.onerror=()=>reject(r.error);r.onsuccess=()=>{const c=r.result;if(!c||out.length>=limit){resolve(out);return}if(skip){const n=skip;skip=0;c.advance(n);return}try{out.push(decode(c.value))}catch(e){reject(e);return}if(out.length>=limit)resolve(out);else c.continue()}})}
export async function directoryPage(owner,path,offset,limit,query=""){if(memory(owner)){const m=memoryReady(owner),q=normalized(query.trim());let rows=memoryRows(m,path);if(q)rows=rows.filter(r=>normalized(r.name).startsWith(q)).sort((a,b)=>{const x=normalized(a.name),y=normalized(b.name);return x<y?-1:x>y?1:0});return {total:rows.length,revision:m.revision,rows:rows.slice(offset,offset+limit).map(r=>({...r}))}}return tx(all,"readonly",async t=>{const state=await stateOf(t,owner);if(!state?.ready)throw Error("index_not_ready");owner=physical(owner,state.active);const revision=state.revision??null,s=t.objectStore(C.rows),b=t.objectStore(C.branches),q=normalized(query.trim());if(q){const source=s.index("name"),key=IDBKeyRange.bound([owner,path,q],[owner,path,q+"\uffff",Number.MAX_SAFE_INTEGER]);const total=await request(source.count(key));return {total,revision,rows:await cursorPage(source,key,offset,limit)}}const total=(await branch(b,owner,path))?.count||0;const rows=limit&&offset<total?await request(s.getAll(IDBKeyRange.bound([owner,path,offset],[owner,path,Math.min(total-1,offset+limit-1)]),limit)):[];if(rows.length!==Math.max(0,Math.min(limit,total-offset)))throw Error("index_corrupt_branch");return {total,revision,rows:rows.map(decode)}})}
// Only IDs, never JSON metadata, are retained for a management commit.
export async function directoryIds(owner,path,revision){if(memory(owner)){const m=memory(owner);if(!m.ready||m.revision!==revision)throw Error("manageOrderChanged");return memoryRows(m,path).map(r=>r.id)}return tx(all,"readonly",async t=>{const state=await request(t.objectStore(C.state).get(owner));if(!state?.ready||(state.revision??null)!==revision)throw Error("manageOrderChanged");owner=physical(owner,state.active);const s=t.objectStore(C.rows);return new Promise((resolve,reject)=>{const ids=[],r=s.openCursor(range(owner,path));r.onerror=()=>reject(r.error);r.onsuccess=()=>{const c=r.result;if(!c){resolve(ids);return}ids.push(c.value.id);c.continue()}})})}
export async function directorySelectionIds(owner,path,selection,revision){if(memory(owner)){const ids=await directoryIds(owner,path,revision),set=new Set(selection.ids);if(set.size!==selection.ids.length||[...set].some(id=>!ids.includes(id)))throw Error("manageOrderChanged");return selection.all?ids.filter(id=>!set.has(id)):[...set]}if(selection.all){const ids=await directoryIds(owner,path,revision),excluded=new Set(selection.ids);if(excluded.size!==selection.ids.length)throw Error("repoInvalid");const available=new Set(ids);if([...excluded].some(id=>!available.has(id)))throw Error("manageOrderChanged");return ids.filter(id=>!excluded.has(id))}return tx(all,"readonly",async t=>{const state=await request(t.objectStore(C.state).get(owner));if(!state?.ready||(state.revision??null)!==revision)throw Error("manageOrderChanged");owner=physical(owner,state.active);const s=t.objectStore(C.rows),ids=[...new Set(selection.ids)];if(ids.length!==selection.ids.length)throw Error("repoInvalid");for(const id of ids){const node=await byId(s,owner,id,path);if(!node||node.path!==path)throw Error("manageOrderChanged")}return ids})}
async function patch(owner,path,kind,value){return tx(all,"readwrite",async t=>{const state=await stateOf(t,owner)||freshState(owner);state.mutation=crypto.randomUUID();t.objectStore(C.state).put(state);if(!state.ready)return false;owner=physical(owner,state.active);const s=t.objectStore(C.rows),b=t.objectStore(C.branches),old=(await branch(b,owner,path))?.count||0;let count=old;if(kind==="create"){if(await byId(s,owner,value.id,path))throw Error("index_duplicate_node");s.put(safeRow(owner,path,count++,value));setBranch(b,owner,childPath(path,value.id),0)}else if(kind==="update"){const r=await byId(s,owner,value.id,path);if(!r||r.path!==path)throw Error("index_missing_node");s.put(safeRow(owner,path,r.rank,value,decode(r).childCount))}else if(kind==="move"){const {from,count:n,to}=value;if(![from,n,to].every(Number.isInteger)||from<0||n<1||from+n>old||to<0||to>old-n)throw Error("index_order_mismatch");const lo=Math.min(from,to),hi=Math.max(from+n,to+n);for(let i=lo;i<hi;i++){const r=await request(s.get([owner,path,i]));if(!r)throw Error("index_missing_rank");await request(s.delete([owner,path,i]));await request(s.put({...r,rank:old+i}))}for(let i=lo;i<hi;i++){const r=await request(s.get([owner,path,old+i]));const target=i>=from&&i<from+n?to+i-from:to<from&&i>=to&&i<from?i+n:to>from&&i>=from+n&&i<to+n?i-n:i;await request(s.delete([owner,path,old+i]));await request(s.put({...r,rank:target}))}}else if(kind==="order"||kind==="delete"){const removed=new Set(kind==="delete"?value:[]);if(kind==="order"){if(value.length!==old||new Set(value).size!==old)throw Error("index_order_mismatch");for(let i=0;i<old;i++){const r=await byId(s,owner,value[i],path);if(!r||r.path!==path||r.rank>=old)throw Error("index_order_mismatch");await request(s.delete([owner,path,r.rank]));await request(s.put({...r,rank:old+i}))}for(let i=0;i<old;i++){const r=await request(s.get([owner,path,old+i]));await request(s.delete([owner,path,old+i]));await request(s.put({...r,rank:i}))}}else{const ranks=new Set();for(const id of removed){const r=await byId(s,owner,id,path);if(!r||r.path!==path)throw Error("index_missing_node");ranks.add(r.rank);await request(s.delete([owner,path,r.rank]))}let next=0;for(let i=0;i<old;i++){if(ranks.has(i))continue;if(next!==i){const r=await request(s.get([owner,path,i]));if(!r)throw Error("index_missing_rank");await request(s.delete([owner,path,i]));await request(s.put({...r,rank:next}))}next++}count=next}for(const id of removed){const prefix=childPath(path,id);for(const store of [s,b]){const k=IDBKeyRange.bound([owner,prefix],[owner,prefix,[]]);await deleteRange(store,k);await deleteRange(store,IDBKeyRange.bound([owner,prefix+"/"],[owner,prefix+"/\uffff",[]]))}}}setBranch(b,owner,path,count);if(path&&count!==old){const r=await byId(s,owner,path.split("/").at(-1),parentPath(path));if(!r)throw Error("index_missing_parent");s.put(safeRow(owner,r.path,r.rank,decode(r),count))}state.revision=crypto.randomUUID();t.objectStore(C.state).put(state);return true})}
export async function applyDirectoryChange(owner,path,kind,value){if(memory(owner)){await invalidateDirectory(owner);return}try{if(await patch(owner,path,kind,value))notify(owner)}catch(e){await invalidateDirectory(owner).catch(()=>{});if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent(C.events.change,{detail:{owner,error:true,invalid:true}}))}}
// Remove only indexes whose owner is the exact expired visitor generation.
export async function purgeVisitorDirectory(owner){
 if(!/^visitor:[0-9a-f-]{36}$/i.test(owner))throw Error("visitor_purge_owner");
 const belongs=k=>{if(k===owner)return true;try{return JSON.parse(k)[0]===owner}catch{return false}};
 for(const k of volatile.keys())if(belongs(k))volatile.delete(k);
 return tx(all,"readwrite",async t=>{const states=t.objectStore(C.state);for(const s of await request(states.getAll()))if(belongs(s.owner)){for(const g of new Set([null,s.active,s.build?.id,...(s.retired||[])]))await eraseGeneration(t,s.owner,g);await request(states.delete(s.owner))}});
}

// Reproject known, verified row metadata after a placement-only mutation.
// The complete source token binds the data to the old placement snapshot.
export async function applyPlacementProjection(owner,previousToken,nextToken,layout,overrides=[]){
 const build=(oldRows)=>{
  const rows=new Map();for(const row of oldRows){if(rows.has(row.id))throw Error("index_duplicate_node");rows.set(row.id,row)}
  for(const row of overrides)rows.set(row.id,row);
  const projected=new Map();
  for(const {path,ids} of layout){
   projected.set(path,ids.map(id=>{const row=rows.get(id);if(!row)throw Error("index_missing_node");return {...row,childCount:0}}));
  }
  for(const [path,rows] of projected)for(const row of rows)row.childCount=projected.get(childPath(path,row.id))?.length||0;
  return projected;
 };
 try{
  const m=memory(owner);
  if(m){
   if(!m.ready||m.sourceToken!==previousToken)return false;
   m.active=build([...m.active.values()].flat());m.sourceToken=nextToken;m.revision=crypto.randomUUID();m.mutation=crypto.randomUUID();notify(owner,false,true);return true;
  }
  const changed=await tx(all,"readwrite",async t=>{
   const state=await stateOf(t,owner);if(!state?.ready||state.sourceToken!==previousToken)return false;
   const key=physical(owner,state.active),s=t.objectStore(C.rows),b=t.objectStore(C.branches),bounds=IDBKeyRange.bound([key],[key,[]]);
   const stored=await request(s.getAll(bounds)),oldBranches=await request(b.getAll(bounds)),projected=build(stored.map(decode)),prior=new Map();
   for(const row of stored){if(!prior.has(row.path))prior.set(row.path,[]);prior.get(row.path).push(row)}
   const changedPaths=new Set(),oldCounts=new Map(oldBranches.map(x=>[x.path,x.count]));
   for(const old of oldBranches)if(!projected.has(old.path))changedPaths.add(old.path);
   for(const [path,rows] of projected){
    const before=prior.get(path)||[],after=rows.map((row,i)=>safeRow(key,path,i,row,row.childCount));
    if(before.length!==after.length||oldCounts.get(path)!==rows.length||before.some((r,i)=>r.rank!==i||r.json!==after[i].json))changedPaths.add(path);
   }
   // Delete old path keys before publishing replacements. All changes and the
   // new revision are committed together; the authoritative index is untouched.
   for(const path of changedPaths){await deleteRange(s,range(key,path));await request(b.delete(branchKey(key,path)))}
   for(const path of changedPaths){const rows=projected.get(path);if(!rows)continue;for(let i=0;i<rows.length;i++)s.put(safeRow(key,path,i,rows[i],rows[i].childCount));setBranch(b,key,path,rows.length)}
   state.sourceToken=nextToken;state.revision=crypto.randomUUID();state.mutation=crypto.randomUUID();t.objectStore(C.state).put(state);return true;
  });
  if(changed)notify(owner);return changed;
 }catch(e){await invalidateDirectory(owner).catch(()=>{});return false}
}

// Legacy rollback restores the original locations and verified contents.
// Reuse a published cache only if both affected branches still match exactly;
// fence concurrent staging builds even on a successful quick recovery.
export async function verifyRecoveredDirectory(owner,branches){
 const matches=(before,rows)=>before.length===rows.length&&before.every((r,i)=>safeRow("compare","",i,r).json===safeRow("compare","",i,rows[i]).json);
 try{
  const m=memory(owner);
  if(m){if(!m.ready||m.sourceToken!=null||branches.some(b=>!matches(memoryRows(m,b.path),b.rows)))return false;m.mutation=crypto.randomUUID();m.revision=crypto.randomUUID();notify(owner,false,true);return true}
  const ok=await tx(all,"readwrite",async t=>{
   const state=await stateOf(t,owner);if(!state?.ready||state.sourceToken!=null)return false;
   const key=physical(owner,state.active),s=t.objectStore(C.rows),branchesStore=t.objectStore(C.branches);
   for(const b of branches){const prior=await request(s.getAll(range(key,b.path))),count=(await branch(branchesStore,key,b.path))?.count??0;if(count!==b.rows.length||!matches(prior.map(decode),b.rows))return false;if(b.path){const parent=await byId(s,key,b.path.split("/").at(-1),parentPath(b.path));if(!parent||decode(parent).childCount!==b.rows.length)return false}}
   state.mutation=crypto.randomUUID();state.revision=crypto.randomUUID();t.objectStore(C.state).put(state);return true;
  });
  if(ok)notify(owner);return ok;
 }catch{return false}
}
