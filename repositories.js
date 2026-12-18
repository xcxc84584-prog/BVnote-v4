import {guardedDelete,recoverInterruptedDeletes} from "./repository-delete-safe.js?v=0159";
import {recoveryStep} from "./repository-relocate.js?v=0159";
import {invalidateBranchIndex,clearBranchIndex,writeBranchIndex} from "./repository-branch-index.js?v=0159";
import {rootStorageIdentity} from "./storage-provider.js?v=0159";
import {CORE} from "./linkcore.js?v=0159";
import {pool,structuralLock,structuralReadLock,repositoryLock,errorCode} from "./task-scheduler.js?v=0159";
import {readOrderState,checkpointOrder,commitMove,applyMove} from "./repository-order.js?v=0159";
import {readJsonFile,writeStorageFile} from "./storage-json.js?v=0159";
import {readPlacement,movePlacement,commitPlacementLocked} from "./repository-placement-store.js?v=0159";
import {listLogicalRepositories,logicalBreadcrumb} from "./repository-placement-navigation.js?v=0159";
import {resolvePhysicalRepository,resolvePhysicalEntry} from "./repository-placement-resolver.js?v=0159";
import {validatePlacementIndex} from "./repository-placement.js?v=0159";
import {verifyRecoveredDirectory,applyPlacementProjection,directoryReady,startDirectoryBuild,finishDirectoryBuild,discardDirectoryBuild,reclaimDirectoryGeneration,writeDirectoryBuildBatch,applyDirectoryChange,directoryIds,directorySelectionIds,invalidateDirectory,activateVolatileDirectory,isVolatileDirectory} from "./table-directory-index.js?v=0159";
const cfg=CORE.repositories;
// Include order, immutable addresses, owner and generation in the cache key.
// A restore that reuses a numeric revision must not reuse unrelated metadata.
async function placementToken(index){
 if(!index)return null;
 const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(index)));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
function placementLayout(index){
 validatePlacementIndex(index);
 const children=new Map();
 for(const e of index.entries){if(!children.has(e.parentId))children.set(e.parentId,[]);children.get(e.parentId).push(e)}
 const branches=[{path:"",id:null,entries:children.get(null)||[]}];
 for(let i=0;i<branches.length;i++){const branch=branches[i];for(const e of branch.entries){branches.push({path:branch.path?branch.path+"/"+e.id:e.id,id:e.id,entries:children.get(e.id)||[]})}}
 return branches;
}
async function syncPlacementCache(root,owner,previous,expected,overrides=[]){
 const identity=repositoryStorageIdentity(root,owner);
 try{
  const next=await readPlacement(repositoryRoot(root),owner);
  if(next&&expected&&await placementToken(next)===await placementToken(expected)&&await applyPlacementProjection(identity,await placementToken(previous),await placementToken(next),placementLayout(next).map(b=>({path:b.path,ids:b.entries.map(e=>e.id)})),overrides))return;
 }catch{}
 await invalidateDirectory(identity).catch(()=>{});
}

const directoryBuilds=new Map();
function directoryBuildLock(identity,fn){const previous=directoryBuilds.get(identity)||Promise.resolve();const job=previous.catch(()=>{}).then(()=>globalThis.navigator?.locks?.request?navigator.locks.request("cluster-note-table-build:"+identity,fn):fn());const tail=job.catch(()=>{});directoryBuilds.set(identity,tail);void tail.finally(()=>{if(directoryBuilds.get(identity)===tail)directoryBuilds.delete(identity)});return job}
export function ensureTableDirectory(root,owner,{force=false,onProgress=()=>{},signal}={}){const identity=repositoryStorageIdentity(root,owner);return directoryBuildLock(identity,async()=>{
 for(let attempt=0;;attempt++){
 let generation;
 const cache=async fn=>{try{return await fn()}catch(e){if(e?.message==="index_build_changed"||e?.name==="AbortError")throw e;throw Object.assign(Error("index_cache_failure"),{cause:e})}};
 try{
 const check=()=>signal?.throwIfAborted(),progress={done:0,discovered:1,manifests:0,nodes:0};
 const publish=stage=>{try{onProgress({...progress,stage})}catch{}};
 check();publish("verify");await ownerCheck(root,owner);check();
 const placement=await readPlacement(repositoryRoot(root),owner),sourceToken=await placementToken(placement);
 if(!force&&attempt===0&&await cache(()=>directoryReady(identity,sourceToken))){publish("cached");return false}
 generation=await structuralLock(()=>{check();return cache(()=>startDirectoryBuild(identity))});check();publish("scan");
 if(placement){
  // Materialize logical branches in the same cache format used by the table.
  // Commit only if the source placement is still the same generation.
  await structuralReadLock(async()=>{
   const disk=repositoryRoot(root),latest=await readPlacement(disk,owner);
   if(!latest||await placementToken(latest)!==sourceToken)throw Error("index_build_changed");
   const branches=placementLayout(latest);
   progress.discovered=branches.length;
   // Resolve each manifest exactly once; use bounded parallel IO and commit
   // cache batches instead of opening one transaction per leaf repository.
   for(let start=0;start<branches.length;){
    check();const batch=branches.slice(start,start+cfg.tableDirectory.buildQueueCompactAt);start+=batch.length;
    const entries=batch.flatMap(b=>b.entries);
    const results=await pool(entries,cfg.tableDirectory.buildParallel,async entry=>{
     check();const {manifest:m}=await resolvePhysicalEntry(disk,entry,{directoryName:cfg.directory,manifestName:cfg.manifest,owner,readManifest:readJsonFile});
     if(m.schema!==cfg.schema)throw Error("placement_schema_mismatch");
     progress.manifests++;publish("scan");
     return {id:entry.id,name:m.name,description:m.description,icon:m.icon,createdAt:m.createdAt,updatedAt:m.updatedAt,hasAvatar:m.avatar===cfg.avatar,...(m.repositoryType==="Map"?{repositoryType:"Map"}:{})};
    });
    const failure=results.find(r=>r.status==="rejected");if(failure)throw failure.reason;
    const rows=new Map(results.map(r=>[r.value.id,r.value]));
    await cache(()=>writeDirectoryBuildBatch(identity,batch.map(b=>({path:b.path,rows:b.entries.map(e=>rows.get(e.id))})),generation));
    progress.done+=batch.length;progress.nodes+=entries.length;publish("scan");
   }
  });
 }else{
 // Each child handle is obtained from its already validated parent enumeration. No recursive owner re-read.
 const queue=[{dir:root,path:""}];let head=0;
 while(head<queue.length){check();const batch=queue.slice(head,head+cfg.tableDirectory.buildParallel);head+=batch.length;
  const results=await structuralReadLock(()=>pool(batch,cfg.tableDirectory.buildParallel,async item=>{
   const children=[];const rows=await scan(item.dir,owner,false,{verified:true,readOnly:true,signal,onValidated:(id,dir)=>children.push({dir,path:item.path?item.path+"/"+id:id}),onManifest:()=>{progress.manifests++;publish("scan")}});
   check();progress.discovered+=children.length;progress.nodes+=rows.length;publish("scan");return {path:item.path,rows,children};
  }));
  const failure=results.find(x=>x.status==="rejected");if(failure)throw failure.reason;check();
  const scanned=results.map(x=>x.value);await cache(()=>writeDirectoryBuildBatch(identity,scanned.filter(x=>x.rows.length||!x.path),generation));
  for(const item of scanned){for(const child of item.children)queue.push(child);progress.done++}check();publish("scan");
  // Release consumed handles and metadata. Compact the queue by batch, not by copying the entire tree.
  for(let i=head-batch.length;i<head;i++)queue[i]=null;
  if(head===queue.length){queue.length=0;head=0}else if(head>=cfg.tableDirectory.buildQueueCompactAt&&head*2>=queue.length){queue.splice(0,head);head=0}
 }
 }
 check();publish("commit");const retired=await structuralLock(async()=>{check();if(placement){const current=await readPlacement(repositoryRoot(root),owner);if(!current||await placementToken(current)!==sourceToken)throw Error("index_build_changed")}return cache(()=>finishDirectoryBuild(identity,generation,sourceToken))});await reclaimDirectoryGeneration(identity,retired.generation).catch(()=>{});publish("done");return true
 }catch(e){if(generation)await discardDirectoryBuild(identity,generation).catch(()=>{});if(e.message==="index_cache_failure"&&!isVolatileDirectory(identity)&&!signal?.aborted){activateVolatileDirectory(identity);continue}if(e.message!=="index_build_changed"||signal?.aborted||attempt>=cfg.tableDirectory.buildRetries)throw e}
 }
})}

const scopes=new WeakMap();
const safeReason=e=>/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(e?.message||"")?e.message:e?.name==="SyntaxError"?"invalid_json":errorCode(e);
async function scanPhase(stage,fn){try{return await fn()}catch(e){throw Object.assign(new Error(safeReason(e)),{name:e.name||"Error",stage:e.stage||stage,diagnostic:e.diagnostic,cause:e})}}
export function repositoryRoot(scope){while(scopes.has(scope))scope=scopes.get(scope).root;return scope}
export function repositoryPath(scope){const ids=[];while(scopes.has(scope)){const s=scopes.get(scope);ids.push(s.id);scope=s.root}return ids.reverse().join('/')}
export const repositoryStorageIdentity=(root,owner)=>rootStorageIdentity(repositoryRoot(root),owner);
// Resolve a logical scope through its account root. Physical ancestry may differ
// after a move, so never use a scoped directory's child listing as its children.
async function placementLocation(root,owner){
 const disk=repositoryRoot(root),index=await readPlacement(disk,owner);
 if(!index)return null;
 const parentId=scopes.get(root)?.id??null;
 if(parentId!==null&&!validatePlacementIndex(index).has(parentId))throw Error("placement_repository_not_found");
 return {disk,index,parentId};
}
async function logicalRows(root,owner,images=false,signal){
 const location=await placementLocation(root,owner);
 if(!location)return null;
 const {disk,index,parentId}=location;
 const rows=await listLogicalRepositories(disk,owner,index,parentId,{signal});
 if(images)for(const row of rows){
  signal?.throwIfAborted();
  if(!row.hasAvatar)continue;
  const {directory}=await resolvePhysicalRepository(disk,index,row.id,{directoryName:cfg.directory,manifestName:cfg.manifest,owner,readManifest:readJsonFile});
  try{row.avatar=await (await (await directory.getFileHandle(cfg.avatar)).getFile()).arrayBuffer()}
  catch(e){if(e.name!=="NotFoundError")throw e}
 }
 return rows;
}
// Explicit opt-in read-only adapter. Legacy production navigation stays unchanged.
// A missing index returns null; an invalid index is never silently ignored.
export async function readLogicalRepositoryView(root,owner,parentId=null,{signal}={}){
 return structuralReadLock(async()=>{
  const disk=repositoryRoot(root);
  await ownerCheck(disk,owner);
  const index=await readPlacement(disk,owner);
  if(!index)return null;
  const rows=await listLogicalRepositories(disk,owner,index,parentId,{signal});
  return {revision:index.revision,parentId,rows,breadcrumb:logicalBreadcrumb(index,parentId)};
 });
}
// Explicit logical-only move API. Never relocates or copies physical directories.
// Callers must use logical listing and logical scope after this operation.
export async function moveRepositoriesByReference(root,owner,parentId,ids,{expectedRevisions={},signal}={}){
 signal?.throwIfAborted();
 if(scopes.has(root))throw Error("placement_root_scope_required");
 await ownerCheck(root,owner);
 if(parentId===null)throw Error("placement_invalid_move");
 const index=await readPlacement(root,owner);
 if(!index)throw Error("placement_not_initialized");
 if(index.owner!==owner)throw Error("placement_owner_or_revision");
 const {resolvePhysicalRepository}=await import("./repository-placement-resolver.js?v=0159");
 const parent=await resolvePhysicalRepository(root,index,parentId,{directoryName:cfg.directory,manifestName:cfg.manifest,owner,readManifest:readJsonFile});
 if(parent.manifest.schema!==cfg.schema||parent.manifest.repositoryType==="Map")throw Error("repoInvalid");
 signal?.throwIfAborted();
 // Recheck the destination inside the same structural write lock that
 // commits the index. This prevents local concurrent parent deletion/type changes.
 let previous;
 const moved=await movePlacement(root,owner,ids,parentId,expectedRevisions,async fresh=>{
  previous=fresh;
  signal?.throwIfAborted();
  const latest=await resolvePhysicalRepository(root,fresh,parentId,{directoryName:cfg.directory,manifestName:cfg.manifest,owner,readManifest:readJsonFile});
  if(latest.manifest.schema!==cfg.schema||latest.manifest.repositoryType==="Map")throw Error("repoInvalid");
  // Verify every source still exists at its immutable physical storage path.
  // A stale index must never be committed over missing or mismatched data.
  for(const id of ids){
   signal?.throwIfAborted();
   const source=await resolvePhysicalRepository(root,fresh,id,{directoryName:cfg.directory,manifestName:cfg.manifest,owner,readManifest:readJsonFile});
   if(source.manifest.schema!==cfg.schema)throw Error("placement_schema_mismatch");
  }
 },committed=>syncPlacementCache(root,owner,previous,committed));
 return moved;
}
// Resolve an entire logical UI route without trusting the saved physical path.
// This read-only adapter is safe for card/table breadcrumbs and recovery.
// Mutating callers must still use the dedicated placement-aware CRUD API.
export async function readLogicalRepositoryRoute(root,owner,path,{signal}={}){
 return structuralReadLock(async()=>{
  if(scopes.has(root))throw Error("placement_root_scope_required");
  await ownerCheck(root,owner);
  signal?.throwIfAborted();
  const index=await readPlacement(root,owner);
  if(!index)throw Error("placement_not_initialized");
  const {restoreLogicalNavigation}=await import("./repository-placement-ui-navigation.js?v=0159");
  const {logicalRepositoryScope}=await import("./repository-placement-navigation.js?v=0159");
  const route=restoreLogicalNavigation(index,path);
  const frames=[];
  for(const id of route.path){
   signal?.throwIfAborted();
   const target=await logicalRepositoryScope(root,owner,index,id);
   frames.push({id,manifest:target.manifest,directory:target.directory});
  }
  const rows=await listLogicalRepositories(root,owner,index,route.currentId,{signal});
  return {revision:index.revision,currentId:route.currentId,path:route.path,frames,rows};
 });
}
// Read-only logical explorer: stable IDs and logical parent are independent
// of physical ancestry. Callers must not pass this scope to legacy mutators.
export async function readLogicalRepositoryBranch(root,owner,id,{signal}={}){
 return structuralReadLock(async()=>{
  if(scopes.has(root))throw Error("placement_root_scope_required");
  await ownerCheck(root,owner);
  signal?.throwIfAborted();
  const index=await readPlacement(root,owner);
  if(!index)throw Error("placement_not_initialized");
  const {logicalRepositoryScope}=await import("./repository-placement-navigation.js?v=0159");
  const target=await logicalRepositoryScope(root,owner,index,id);
  signal?.throwIfAborted();
  const rows=await listLogicalRepositories(root,owner,index,id,{signal});
  return {id,revision:index.revision,rows,breadcrumb:target.breadcrumb,
   directory:target.directory,manifest:target.manifest};
 });
}
export const refreshBranchIndex=(owner,root)=>structuralLock(()=>clearBranchIndex(root?repositoryStorageIdentity(root,owner):owner));
// A scoped handle exposes only its own repository directory; ownership is checked on the real root and every ancestor.
export async function childRepositoryScope(root,owner,id){const depth=scopes.get(root)?.depth||0;if(depth&&!cfg.allowNestedSubRepositories)throw Error('repoInvalid');const {dir,m}=await ownRepository(root,owner,id);const scope={getDirectoryHandle:(name,options)=>{if(name!==cfg.directory)throw Error('repoInvalid');return dir.getDirectoryHandle(name,options)},queryPermission:options=>dir.queryPermission?dir.queryPermission(options):Promise.resolve('granted'),requestPermission:options=>dir.requestPermission?dir.requestPermission(options):Promise.resolve('granted')};scopes.set(scope,{root,owner,id,depth:depth+1,dir,manifest:m});return scope}

export function normalizeRepository(input){const name=String(input.name||"").trim(),description=String(input.description||"").trim();if(!name||name.length>cfg.nameMax||description.length>cfg.descriptionMax)throw Error("repoInvalid");const icon=cfg.icons.includes(input.icon)?input.icon:cfg.icons[0];return {name,description,icon}}
async function write(dir,name,data){await writeStorageFile(dir,name,data)}
async function ownerCheck(root,owner){const scope=scopes.get(root);if(scope){if(scope.owner!==owner)throw Error('mismatch');const current=await ownRepository(scope.root,owner,scope.id);if(current.dir.isSameEntry&&!await current.dir.isSameEntry(scope.dir))throw Error('mismatch');return;}const f=await root.getFileHandle(CORE.storage.manifest);const m=await readJsonFile(f);if(m.owner!==owner||m.schema!==CORE.schema)throw Error("mismatch")}
async function scan(root,owner,images=false,options={}){options.signal?.throwIfAborted();if(!options.verified)await scanPhase("root_manifest",()=>ownerCheck(root,owner));let base;try{base=await scanPhase("repository_directory",()=>root.getDirectoryHandle(cfg.directory))}catch(e){if(e.name==="NotFoundError")return [];throw e}if(!options.readOnly)await recoverInterruptedDeletes(base,owner);const entries=[];await scanPhase("directory_list",async()=>{for await(const [id,dir] of base.entries()){options.signal?.throwIfAborted();if(dir.kind==="directory"&&/^repo_[0-9a-f-]{36}$/.test(id))entries.push([id,dir])}});if(entries.length===0)return [];const orderPromise=scanPhase("order_read",()=>readOrderState(base,owner)).then(state=>({state}),error=>({error}));const results=await pool(entries,cfg.ioConcurrency,async([id,dir])=>{options.signal?.throwIfAborted();try{let f;try{f=await dir.getFileHandle(cfg.manifest)}catch(e){if(e.name==="NotFoundError")return null;throw e}let m;try{m=await readJsonFile(f)}catch(e){if(e.code!=="invalid_json"&&e.name!=="SyntaxError")throw e;if(!options.readOnly&&!options.isolateInvalid)throw e;options.result?.damagedIds?.push(id);options.onWarning?.("repository_manifest",1,{repositoryId:id,reason:e.jsonKind||"malformed",bytes:e.jsonBytes});return null}if(m.id!==id||m.owner!==owner||m.schema!==cfg.schema)return null;let data;try{data=normalizeRepository(m)}catch(e){if(!options.readOnly&&!options.isolateInvalid)throw e;options.result?.damagedIds?.push(id);options.onWarning?.("repository_manifest",1,{repositoryId:id,reason:"invalid_metadata"});return null}let avatar=null;if(images&&m.avatar===cfg.avatar){try{avatar=await (await (await dir.getFileHandle(cfg.avatar)).getFile()).arrayBuffer()}catch(e){if(e.name!=="NotFoundError")throw e}}options.onValidated?.(id,dir);return {...data,id,createdAt:m.createdAt,updatedAt:m.updatedAt,avatar,hasAvatar:m.avatar===cfg.avatar,...((m.repositoryType==="Map"||base.repositoryKind?.(id)==="Map")?{repositoryType:"Map"}:{})}}finally{options.onManifest?.()}});const error=results.find(r=>r.status==="rejected");if(error)await scanPhase("repository_manifest",()=>{throw error.reason});const rows=results.map(r=>r.value).filter(Boolean).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))||a.id.localeCompare(b.id));const ordering=await orderPromise;if(ordering.error)throw ordering.error;const state=ordering.state;if(state.damaged)options.onWarning?.("order_read",1);const map=new Map(rows.map(r=>[r.id,r])),ordered=reconcileOrder(state.order,rows.map(r=>r.id)).map(id=>map.get(id));if(options.result){options.result.base=base;options.result.state=state}return ordered}
export const listRepositories=(root,owner,images=true,{readOnly=false,onWarning}={})=>structuralLock(async()=>{
 await scanPhase("root_manifest",()=>ownerCheck(root,owner));
 const logical=await logicalRows(root,owner,images);
 if(logical)return logical;
 const result={},rows=await scan(root,owner,images,{result,readOnly,onWarning,verified:true});if(rows.length&&!readOnly){const {base,state}=result,order=rows.map(r=>r.id);if(JSON.stringify(state.order)!==JSON.stringify(order)||state.pending>0)await checkpointOrder(base,owner,order,state.revision+1,state.compacted)}return rows
});
// Keep the manifest, child directory and sidecar on the same verified handle.
export function readChildSnapshot(root,owner,id,readSidecar,cachedChildren=null){
 return structuralReadLock(async()=>{
  const scope=await childRepositoryScope(root,owner,id);
  const {dir,manifest:m}=scopes.get(scope);
  const [data,children]=await Promise.all([
   readSidecar(dir),cachedChildren??readScopeRows(scope,owner)
  ]);
  const row={...normalizeRepository(m),id:m.id,createdAt:m.createdAt,updatedAt:m.updatedAt,avatar:null,hasAvatar:m.avatar===cfg.avatar,...(m.repositoryType==="Map"?{repositoryType:"Map"}:{})};
  return {scope,dir,data,children,row};
 });
}
async function readScopeRows(scope,owner,signal){
 return await logicalRows(scope,owner,false,signal)??await scan(scope,owner,false,{verified:true,readOnly:true,signal});
}
// Read-only Explorer path: validate ancestry once within the structural lock; never checkpoint order during expansion.
export function listChildRepositories(root,owner,id,signal,onVerified,onScanned){const queued=performance.now();return structuralReadLock(async()=>{if(signal?.aborted)throw new DOMException('Cancelled','AbortError');const start=performance.now(),scope=await childRepositoryScope(root,owner,id),verified=performance.now();if(signal?.aborted)throw new DOMException('Cancelled','AbortError');if(onVerified)await onVerified(scope);if(signal?.aborted)throw new DOMException('Cancelled','AbortError');const readStart=performance.now(),rows=await readScopeRows(scope,owner,signal),end=performance.now();if(signal?.aborted)throw new DOMException('Cancelled','AbortError');if(onScanned)onScanned(scope,rows);const cacheWriteStart=performance.now();if(!await placementLocation(scope,owner))await writeBranchIndex(repositoryRoot(scope),repositoryStorageIdentity(scope,owner),repositoryPath(scope),rows);const cacheWriteMs=Math.round(performance.now()-cacheWriteStart);return {scope,rows,timing:{queueMs:Math.round(start-queued),verifyMs:Math.round(verified-start),indexMs:Math.round(readStart-verified),readMs:Math.round(end-readStart),cacheWriteMs,totalMs:Math.round(performance.now()-queued)}}})}
export async function loadRepositoryAvatar(root,owner,id){const {dir,m}=await ownRepository(root,owner,id);if(m.avatar!==cfg.avatar)return null;try{return await (await (await dir.getFileHandle(cfg.avatar)).getFile()).arrayBuffer()}catch(e){if(e.name==='NotFoundError')return null;throw e}}
async function createUnlocked(root,owner,input,onProgress){const data=normalizeRepository(input);await ownerCheck(root,owner);const snapshot={damagedIds:[]},before=await scan(root,owner,false,{result:snapshot,isolateInvalid:true});if(input.avatar&&(!(input.avatar instanceof Blob)||input.avatar.type!=="image/png"||input.avatar.size>cfg.imageMax))throw Error("repoImageInvalid");onProgress?.(1);const base=await root.getDirectoryHandle(cfg.directory,{create:true}),id="repo_"+crypto.randomUUID(),dir=await base.getDirectoryHandle(id,{create:true});const ts=new Date().toISOString();const meta={...data,id,owner,schema:cfg.schema,createdAt:ts,updatedAt:ts,avatar:input.avatar?cfg.avatar:null,...(input.repositoryType==="Map"?{repositoryType:"Map"}:{})};try{await dir.getDirectoryHandle(cfg.files,{create:true});if(input.avatar)await write(dir,cfg.avatar,input.avatar);await write(dir,cfg.manifest,JSON.stringify(meta,null,2));onProgress?.(2)}catch(e){try{await base.removeEntry(id,{recursive:true})}catch{}throw e}try{const current={damagedIds:[]},rows=await scan(root,owner,false,{result:current,isolateInvalid:true});if(!rows.some(r=>r.id===id))throw Error("manageOrderChanged");const state=current.state,ids=[...rows.map(r=>r.id),...current.damagedIds];const ordered=reconcileOrder(state.order,[...before.map(r=>r.id),...ids.filter(x=>x!==id)]);await checkpointOrder(base,owner,[...ordered,id],state.revision+1,state.compacted);onProgress?.(3)}catch(e){try{await base.removeEntry(id,{recursive:true})}catch{}throw e}return {...data,id,createdAt:ts,updatedAt:ts,avatar:input.avatar?await input.avatar.arrayBuffer():null,hasAvatar:!!input.avatar,...(meta.repositoryType?{repositoryType:meta.repositoryType}:{})}}

export function reconcileOrder(order,ids){const allowed=new Set(ids),seen=new Set();return [...order,...ids].filter(id=>allowed.has(id)&&!seen.has(id)&&seen.add(id))}
export function moveBlock(order,selection,position){const chosen=new Set(selection),indices=order.map((id,i)=>chosen.has(id)?i:-1).filter(i=>i>=0);if(!indices.length||indices.length!==chosen.size||indices.at(-1)-indices[0]+1!==indices.length)throw Error("manageContinuous");const out=[...order],block=out.splice(indices[0],indices.length);if(!Number.isInteger(position)||position<0||position>out.length)throw Error("manageContinuous");out.splice(position,0,...block);return out}
async function saveOrderUnlocked(root,owner,order,expected=null,op=null){await ownerCheck(root,owner);const base=await root.getDirectoryHandle(cfg.directory,{create:true});const state=await readOrderState(base,owner);if(expected&&op&&JSON.stringify(state.order)===JSON.stringify(expected)){if(JSON.stringify(applyMove(expected,op))!==JSON.stringify(order))throw Error("manageOrderChanged");return commitMove(base,owner,expected,op,state)}const ids=expected&&!state.damaged?state.order:(await scan(root,owner)).map(r=>r.id),allowed=new Set(ids);if(expected&&JSON.stringify(ids)!==JSON.stringify(expected))throw Error("manageOrderChanged");if(order.length!==ids.length||new Set(order).size!==ids.length||order.some(id=>!allowed.has(id)))throw Error("manageOrderChanged");await checkpointOrder(base,owner,order,state.revision+1);return order}
async function ownRepository(root,owner,id){
 await ownerCheck(root,owner);
 if(!/^repo_[0-9a-f-]{36}$/.test(id))throw Error("repoInvalid");
 const logical=await placementLocation(root,owner);
 if(logical){
  const entry=validatePlacementIndex(logical.index).get(id);
  if(!entry||entry.parentId!==logical.parentId)throw Error("placement_repository_not_found");
  const {directory:dir,manifest:m}=await resolvePhysicalRepository(logical.disk,logical.index,id,{directoryName:cfg.directory,manifestName:cfg.manifest,owner,readManifest:readJsonFile});
  if(m.schema!==cfg.schema)throw Error("placement_schema_mismatch");
  return {dir,m,entry};
 }
 const base=await root.getDirectoryHandle(cfg.directory),dir=await base.getDirectoryHandle(id),f=await dir.getFileHandle(cfg.manifest),m=await readJsonFile(f);
 if(m.owner!==owner||m.id!==id||m.schema!==cfg.schema)throw Error("mismatch");
 return {base,dir,m};
}
async function updateUnlocked(root,owner,id,input){const data=normalizeRepository(input),{dir,m}=await ownRepository(root,owner,id);const avatar=input.avatar;if(avatar&&(!(avatar instanceof Blob)||avatar.type!=="image/png"||avatar.size>cfg.imageMax))throw Error("repoImageInvalid");if(avatar&&!input.keepAvatar)await write(dir,cfg.avatar,avatar);const meta={...m,...data,updatedAt:new Date().toISOString(),avatar:input.keepAvatar?m.avatar:avatar?cfg.avatar:null};await write(dir,cfg.manifest,JSON.stringify(meta,null,2));if(!input.keepAvatar&&!avatar&&m.avatar===cfg.avatar){try{await dir.removeEntry(cfg.avatar)}catch{}}return {...data,id,createdAt:m.createdAt,updatedAt:meta.updatedAt,avatar:avatar?await avatar.arrayBuffer():null,hasAvatar:meta.avatar===cfg.avatar,...(meta.repositoryType?{repositoryType:meta.repositoryType}:{})}}
async function phase(stage,fn,trace){const start=performance.now();try{const r=await fn();trace.push({stage,ok:true,durationMs:Math.round(performance.now()-start)});return r}catch(e){trace.push({stage,ok:false,code:errorCode(e),rawName:/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(e?.name||"")?e.name:"UnclassifiedError",durationMs:Math.round(performance.now()-start)});throw Object.assign(new Error(errorCode(e)),{name:e.name||"Error",stage,cause:e})}}
async function entriesOf(dir){const out=[];for await(const entry of dir.entries())out.push(entry);return out}
async function removeTree(dir,trace){const entries=await phase("enumerate_entries",()=>entriesOf(dir),trace);for(const [name,handle] of entries){if(handle.kind==="directory"){await removeTree(handle,trace);await phase("manual_folder_delete",()=>dir.removeEntry(name),trace)}else await phase("manual_file_delete",()=>dir.removeEntry(name),trace)}}
async function absent(base,id,trace){try{await phase("verify_deleted",()=>base.getDirectoryHandle(id),trace);return false}catch(e){if(e.name==="NotFoundError")return true;throw e}}
async function removeOwnedDirectory(base,id,owned,trace){
 const dir=owned.dir;
 if(dir.queryPermission&&await phase("permission_check",()=>dir.queryPermission({mode:"readwrite"}),trace)!=="granted")throw Object.assign(new Error("Permission denied"),{name:"NotAllowedError",stage:"permission_check"});
 if(base.supportsRecursiveTrash===true){await phase("cloud_recursive_trash",()=>base.removeEntry(id,{recursive:true}),trace);return "cloud_recursive"}
 if(base.supportsRecursiveTrash!==true)return phase("guarded_local_delete",()=>guardedDelete(base,owned.m.owner,id),trace);
 const entries=await phase("enumerate_entries",()=>entriesOf(dir),trace);
 let manifestRemoved=false;
 try{
 for(const [name,handle] of entries){if(name===cfg.manifest)continue;if(handle.kind==="directory"){await removeTree(handle,trace);await phase("manual_folder_delete",()=>dir.removeEntry(name),trace)}else await phase("manual_file_delete",()=>dir.removeEntry(name),trace)}
 await phase("manual_manifest_delete",()=>dir.removeEntry(cfg.manifest),trace);manifestRemoved=true;
 await phase("manual_root_delete",()=>base.removeEntry(id),trace);
 return "manual";
 }catch(e){
 if(manifestRemoved){let gone=false;try{gone=await absent(base,id,trace)}catch{}if(gone)return "manual";try{await phase("restore_manifest",()=>write(dir,cfg.manifest,JSON.stringify(owned.m,null,2)),trace)}catch(restoreError){throw Object.assign(new Error("Manifest restoration failed"),{name:restoreError.name,stage:"restore_manifest",cause:e})}}
 throw e;
 }
}
const reportDelete=(onProgress,stage,done,total)=>{try{onProgress?.({stage,done,total})}catch{}};
async function deleteUnlocked(root,owner,ids,onProgress){await ownerCheck(root,owner);const base=await root.getDirectoryHandle(cfg.directory);const state=await readOrderState(base,owner),unique=[...new Set(ids)];if(unique.some(id=>!/^repo_[0-9a-f-]{36}$/.test(id)))throw Error("repoInvalid");const traces=new Map();const results=[];reportDelete(onProgress,"manageDelete",0,unique.length);for(const id of unique){const outcome=await repositoryLock(owner,id,async()=>{const trace=[];traces.set(id,trace);let owned;try{owned=await phase("resolve_handle",()=>ownRepository(root,owner,id),trace)}catch(e){if(e.name==="NotFoundError"&&await absent(base,id,trace)){if(base.supportsRecursiveTrash!==true){await phase("recover_pending_delete",()=>recoverInterruptedDeletes(base,owner),trace)}if(await absent(base,id,trace))return "already_missing";}e.stage=e.stage||"verify_repository";throw e}let method;try{method=await removeOwnedDirectory(base,id,owned,trace)}catch(e){e.stage=e.stage||"remove_directory";throw e}if(!await absent(base,id,trace))throw Object.assign(Error("Directory still exists"),{name:"DeleteVerificationError",stage:"verify_deleted"});return method}).then(value=>({status:"fulfilled",value}),reason=>({status:"rejected",reason}));results.push(outcome);reportDelete(onProgress,"manageDelete",results.length,unique.length);if(outcome.status==="rejected")break;}const deleted=[],failed=[],errors=[],methods=[];results.forEach((r,i)=>{if(r.status==="fulfilled"){deleted.push(unique[i]);methods.push(r.value||"already_missing")}else{failed.push(unique[i]);errors.push({code:errorCode(r.reason),stage:r.reason?.stage||"delete_directory"})}});// Stop at the first failure: untouched repositories must never be deleted
// after an earlier repository is left in an uncertain partial state.
for(const id of unique.slice(results.length)){failed.push(id);errors.push({code:"delete_skipped_after_failure",stage:"not_started"})}let orderSaved=true;try{if(deleted.length){const gone=new Set(deleted);await checkpointOrder(base,owner,state.order.filter(id=>!gone.has(id)),state.revision+1,state.compacted)}}catch(e){orderSaved=false;errors.push({code:errorCode(e),stage:"save_order"})}return {deleted,failed,orderSaved,errors,methods,traces:[...traces.values()]}}
async function requireLegacyStructure(root,owner){if(await readPlacement(repositoryRoot(root),owner))throw Error("placement_legacy_structure_disabled")}
function nextPlacement(index,changes){return {...index,...changes,revision:index.revision+1}}
async function createLogical(location,owner,input,onProgress){
 const {disk,index,parentId}=location,data=normalizeRepository(input);
 if(input.avatar&&(!(input.avatar instanceof Blob)||input.avatar.type!=="image/png"||input.avatar.size>cfg.imageMax))throw Error("repoImageInvalid");
 if(parentId!==null){
  const parent=await resolvePhysicalRepository(disk,index,parentId,{directoryName:cfg.directory,manifestName:cfg.manifest,owner,readManifest:readJsonFile});
  if(parent.manifest.repositoryType==="Map"&&input.repositoryType==="Map")throw Error("repoInvalid");
 }
 onProgress?.(1);
 // New directories are independent of logical ancestry.
 const base=await disk.getDirectoryHandle(cfg.directory,{create:true}),id="repo_"+crypto.randomUUID();
 const dir=await base.getDirectoryHandle(id,{create:true}),ts=new Date().toISOString();
 const meta={...data,id,owner,schema:cfg.schema,createdAt:ts,updatedAt:ts,avatar:input.avatar?cfg.avatar:null,...(input.repositoryType==="Map"?{repositoryType:"Map"}:{})};
 try{
  await dir.getDirectoryHandle(cfg.files,{create:true});
  if(input.avatar)await write(dir,cfg.avatar,input.avatar);
  await write(dir,cfg.manifest,JSON.stringify(meta,null,2));
  const verified=await readJsonFile(await dir.getFileHandle(cfg.manifest));
  if(verified.id!==id||verified.owner!==owner)throw Error("placement_physical_identity_mismatch");
  onProgress?.(2);
  location.committed=await commitPlacementLocked(disk,owner,index.revision,nextPlacement(index,{entries:[{id,parentId,storagePath:[id],revision:0},...index.entries]}));
 }catch(e){
  // A failed response can occur after the head was committed. Remove only
  // when a fresh, readable head proves this ID was never published.
  try{const fresh=await readPlacement(disk,owner);if(fresh&&!fresh.entries.some(x=>x.id===id))await base.removeEntry(id,{recursive:true})}catch{}
  throw e;
 }
 onProgress?.(3);
 return {...data,id,createdAt:ts,updatedAt:ts,avatar:input.avatar?await input.avatar.arrayBuffer():null,hasAvatar:!!input.avatar,...(meta.repositoryType?{repositoryType:meta.repositoryType}:{})};
}
async function reorderLogical(location,owner,order,expected,op){
 const {disk,index,parentId}=location,children=index.entries.filter(e=>e.parentId===parentId),ids=children.map(e=>e.id);
 if(expected&&JSON.stringify(ids)!==JSON.stringify(expected))throw Error("manageOrderChanged");
 if(order.length!==ids.length||new Set(order).size!==ids.length||order.some(id=>!ids.includes(id)))throw Error("manageOrderChanged");
 if(op&&expected&&JSON.stringify(applyMove(expected,op))!==JSON.stringify(order))throw Error("manageOrderChanged");
 const byId=new Map(children.map(e=>[e.id,e]));let i=0;
 const entries=index.entries.map(e=>e.parentId===parentId?byId.get(order[i++]):e);
 location.committed=await commitPlacementLocked(disk,owner,index.revision,nextPlacement(index,{entries}));
 return order;
}
async function deleteLogical(location,owner,ids,onProgress=()=>{}){
 const {disk,index,parentId}=location,byId=validatePlacementIndex(index),chosen=new Set(ids);
 if(!chosen.size||chosen.size!==ids.length||ids.some(id=>byId.get(id)?.parentId!==parentId))throw Error("manageOrderChanged");
 const removed=new Set(chosen);
 for(const entry of index.entries){
  let parent=entry.parentId;
  while(parent!==null){if(chosen.has(parent)){removed.add(entry.id);break}parent=byId.get(parent).parentId}
 }
 // Verify each affected repository before publishing its removal.
 let verified=0;reportDelete(onProgress,"storageVerifying",0,removed.size);
 for(const id of removed){await resolvePhysicalEntry(disk,byId.get(id),{directoryName:cfg.directory,manifestName:cfg.manifest,owner,readManifest:readJsonFile});reportDelete(onProgress,"storageVerifying",++verified,removed.size)}
 const retired=[...(index.retired||[]),...index.entries.filter(e=>removed.has(e.id)).map(e=>({id:e.id,storagePath:e.storagePath,...(e.storageOrigin?{storageOrigin:e.storageOrigin}:{})}))];
 const entries=index.entries.filter(e=>!removed.has(e.id));
 reportDelete(onProgress,"storageFinishing");
 location.committed=await commitPlacementLocked(disk,owner,index.revision,nextPlacement(index,{entries,retired}));
 // Physical cleanup is best effort. Live references below a removed physical
 // ancestor keep that ancestor intact until they are also removed.
 const cleanup=await cleanupRetiredLocked(disk,owner,onProgress,location.committed).catch(()=>({pending:retired.length}));
 if(cleanup.index)location.committed=cleanup.index;
 return {deleted:[...chosen],failed:[],orderSaved:true,errors:[],cleanup:cleanup.pending?[{code:"placement_cleanup_pending",count:cleanup.pending}]:[],methods:["logical"]};
}
const pathContains=(a,b)=>a.length<=b.length&&a.every((id,i)=>id===b[i]);
async function cleanupRetiredLocked(disk,owner,onProgress=()=>{},expected=null){
 const index=await readPlacement(disk,owner),retired=index.retired||[],pending=[];
 if(expected&&await placementToken(expected)!==await placementToken(index))throw Error("placement_revision_conflict");
 let processed=0;reportDelete(onProgress,"manageDelete",0,retired.length);
 for(const entry of retired){
  reportDelete(onProgress,"manageDelete",processed++,retired.length);
  const path=entry.storagePath;
  if(!Array.isArray(path)||!path.length||path.at(-1)!==entry.id||path.some(id=>!/^repo_[0-9a-f-]{36}$/.test(id)))throw Error("placement_invalid_storage_path");
  if(index.entries.some(live=>live.storageOrigin===entry.storageOrigin&&pathContains(path,live.storagePath))){pending.push(entry);continue}
  try{
   let parent=disk.placementPhysicalRoot??disk;
   if(entry.storageOrigin==="study")parent=await parent.getDirectoryHandle("cluster-study");
   for(const id of path.slice(0,-1))parent=await (await parent.getDirectoryHandle(cfg.directory)).getDirectoryHandle(id);
   const base=await parent.getDirectoryHandle(cfg.directory),dir=await base.getDirectoryHandle(entry.id);
   const m=await readJsonFile(await dir.getFileHandle(cfg.manifest));
   if(m.id!==entry.id||m.owner!==owner||m.schema!==cfg.schema)throw Error("placement_physical_identity_mismatch");
   await removeOwnedDirectory(base,entry.id,{dir,m},[]);
  }catch(e){if(e.name!=="NotFoundError")pending.push(entry)}
 }
 reportDelete(onProgress,"manageDelete",processed,retired.length);
 const committed=pending.length!==retired.length?await commitPlacementLocked(disk,owner,index.revision,nextPlacement(index,{retired:pending})):index;
 return {pending:pending.length,index:committed};
}
export const createRepository=(...args)=>structuralLock(async()=>{
 const [root,owner,input,progress]=args;await ownerCheck(root,owner);
 const logical=await placementLocation(root,owner);
 if(logical){const result=await createLogical(logical,owner,input,progress);await syncPlacementCache(root,owner,logical.index,logical.committed,[result]);return result}
 await invalidateBranchIndex(repositoryStorageIdentity(root,owner),repositoryPath(root));const result=await createUnlocked(...args);await applyDirectoryChange(repositoryStorageIdentity(root,owner),repositoryPath(root),"create",result);return result
});
export const updateRepository=(...args)=>structuralLock(()=>repositoryLock(args[1],args[2],async()=>{
 const [root,owner]=args;await ownerCheck(root,owner);
 const logical=await placementLocation(root,owner);if(logical){
  // Advance the authoritative generation before changing metadata, so a crash
  // between the file write and cache update cannot reuse an old ready cache.
  logical.committed=await commitPlacementLocked(logical.disk,owner,logical.index.revision,nextPlacement(logical.index,{}));
  try{const result=await updateUnlocked(...args);await syncPlacementCache(root,owner,logical.index,logical.committed,[result]);return result}catch(e){await invalidateDirectory(repositoryStorageIdentity(root,owner)).catch(()=>{});throw e}
 }
 await invalidateBranchIndex(repositoryStorageIdentity(root,owner),repositoryPath(root));const result=await updateUnlocked(...args);await applyDirectoryChange(repositoryStorageIdentity(root,owner),repositoryPath(root),"update",result);return result
}));
export const saveRepositoryOrder=(...args)=>structuralLock(async()=>{
 const [root,owner,order,expected,op]=args;await ownerCheck(root,owner);
 const logical=await placementLocation(root,owner);
 if(logical){const result=await reorderLogical(logical,owner,order,expected,op);await syncPlacementCache(root,owner,logical.index,logical.committed);return result}
 await invalidateBranchIndex(repositoryStorageIdentity(root,owner),repositoryPath(root));const result=await saveOrderUnlocked(...args);await applyDirectoryChange(repositoryStorageIdentity(root,owner),repositoryPath(root),"order",order);return result
});
export const deleteRepositories=(...args)=>structuralLock(async()=>{
 const [root,owner,ids,onProgress]=args;await ownerCheck(root,owner);
 const logical=await placementLocation(root,owner);
 if(logical){const result=await deleteLogical(logical,owner,ids,onProgress);reportDelete(onProgress,"tableBuildCommit");await syncPlacementCache(root,owner,logical.index,logical.committed);return result}
 await invalidateBranchIndex(repositoryStorageIdentity(root,owner),repositoryPath(root),Array.isArray(ids)?ids:[]);const result=await deleteUnlocked(...args);await applyDirectoryChange(repositoryStorageIdentity(root,owner),repositoryPath(root),"delete",result.deleted);return result
});

// Resolve a Chat/Map workspace by its logical ID, even after a reference move.
// This does not grant write permission; callers must still use authorized APIs.
export async function logicalWorkspaceDirectory(root,owner,id,{signal}={}){
 return structuralReadLock(async()=>{
  if(scopes.has(root))throw Error("placement_root_scope_required");
  await ownerCheck(root,owner);
  signal?.throwIfAborted();
  const index=await readPlacement(root,owner);
  if(!index)throw Error("placement_not_initialized");
  const {resolvePhysicalRepository}=await import("./repository-placement-resolver.js?v=0159");
  const result=await resolvePhysicalRepository(root,index,id,{directoryName:cfg.directory,manifestName:cfg.manifest,owner,readManifest:readJsonFile});
  if(result.manifest.schema!==cfg.schema)throw Error("placement_schema_mismatch");
  signal?.throwIfAborted();
  return {directory:result.directory,manifest:result.manifest,revision:index.revision};
 });
}
export async function workspaceDirectory(root,owner,id){const {dir}=await ownRepository(root,owner,id);return dir;}
// TSAC stores message/attachment operations by physical container. Keep that
// key stable when the logical parent changes. Study-root data uses its own API.
export async function repositoryPhysicalContainer(root,owner,id){
 const {entry}=await ownRepository(root,owner,id);
 if(entry?.storageOrigin==="study")return null;
 return entry?entry.storagePath.join("/"):[repositoryPath(root),id].filter(Boolean).join("/");
}


// Table management uses its captured index revision and the existing structural/ownership gates.
export function deleteTableRepositories(root,owner,selection,revision,onProgress){return structuralLock(async()=>{
 await ownerCheck(root,owner);const logical=await placementLocation(root,owner);const identity=repositoryStorageIdentity(root,owner),path=repositoryPath(root),targets=await directorySelectionIds(identity,path,selection,revision);
 if(!targets.length)throw Error("repoInvalid");
 if(logical){const result=await deleteLogical(logical,owner,targets,onProgress);reportDelete(onProgress,"tableBuildCommit");await syncPlacementCache(root,owner,logical.index,logical.committed);return result}
 await invalidateBranchIndex(identity,path,targets);
 const result=await deleteUnlocked(root,owner,targets,onProgress);
 reportDelete(onProgress,"tableBuildCommit");await applyDirectoryChange(identity,path,"delete",result.deleted);
 return result;
})}
export function moveTableRepositories(root,owner,selected,op,revision){return structuralLock(async()=>{
 await ownerCheck(root,owner);const logical=await placementLocation(root,owner);const identity=repositoryStorageIdentity(root,owner),path=repositoryPath(root),expected=await directoryIds(identity,path,revision);
 if(selected.length!==op.count||selected.some((id,i)=>id!==expected[op.from+i]))throw Error("manageOrderChanged");
 const order=applyMove(expected,op);
 if(logical){await reorderLogical(logical,owner,order,expected,op);await syncPlacementCache(root,owner,logical.index,logical.committed);return true}
 await invalidateBranchIndex(identity,path);
 await saveOrderUnlocked(root,owner,order,expected,op);
 await applyDirectoryChange(identity,path,"move",op);
 return true;
})}

// Move only siblings into a Chat sibling; this makes self/descendant cycles
// impossible. Keep identity and all sidecars, and use the same structural gate
// as create/delete/reorder. Report only completed moves, not elapsed time.
// The journal is kept on the bound storage root, not in disposable browser
// caches. The last terminal record remains to avoid deleting cloud files.
const moveJournal=".cluster-note-relocation.json";
const journalId=id=>typeof id==="string"&&/^repo_[0-9a-f-]{36}$/.test(id);
async function readMoveJournal(root){
 try{return await readJsonFile(await root.getFileHandle(moveJournal))}
 catch(e){if(e.name==="NotFoundError")return null;throw e}
}
async function saveMoveJournal(root,j){await write(root,moveJournal,JSON.stringify(j))}
async function repairDirectoryCache(base,owner,j,onProgress=()=>{},allowReuse=true){
 const {registeredStorageDescriptor,storageIdentity}=await import("./storage-provider.js?v=0159");
 const descriptor=registeredStorageDescriptor(base),primary=repositoryStorageIdentity(base,owner);
 const combined=descriptor?storageIdentity({...descriptor,rootId:JSON.stringify(["combined",descriptor.rootId])}):null;
 const identities=[primary,...(combined?[combined]:[])];
 try{onProgress({phase:"index",done:0,total:1})}catch{}
 for(const identity of identities){
  await clearBranchIndex(identity);
  let retained=false;
  if(allowReuse)try{
   const view=identity===primary?base:(await (await import("./unified-directory.js?v=0159")).directoryView(base,owner))?.root;
   if(view&&await directoryReady(identity,null)){
    let source=view;for(const part of j.path.split("/").filter(Boolean))source=await childRepositoryScope(source,owner,part);
    const target=await childRepositoryScope(source,owner,j.parentId);
    const rows=await Promise.all([scan(source,owner,false,{readOnly:true}),scan(target,owner,false,{readOnly:true})]);
    const child=(path,id)=>path?path+"/"+id:id;
    const branches=[{path:j.path,rows:rows[0]},{path:child(j.path,j.parentId),rows:rows[1]}],queue=[];
    // A repaired copy can contain a changed nested manifest even when its root
    // looks identical. Verify restored subtrees too, never unrelated branches.
    for(const item of j.items)if(rows[0].some(r=>r.id===item.id))queue.push({dir:await childRepositoryScope(source,owner,item.id),path:child(j.path,item.id)});
    for(let i=0;i<queue.length;){
     const batch=queue.slice(i,i+cfg.tableDirectory.buildParallel);i+=batch.length;
     const results=await pool(batch,cfg.tableDirectory.buildParallel,async ({dir,path})=>{
      const rows=await scan(dir,owner,false,{verified:true,readOnly:true,onValidated:(id,dir)=>queue.push({dir,path:child(path,id)})});
      return {path,rows};
     });
     const failure=results.find(r=>r.status==="rejected");if(failure)throw failure.reason;
     branches.push(...results.map(r=>r.value));
    }
    retained=await verifyRecoveredDirectory(identity,branches);
   }
  }catch{}
  if(!retained)await invalidateDirectory(identity).catch(()=>{});
 }
 try{onProgress({phase:"index",done:1,total:1})}catch{}
}
async function recoverMoveUnlocked(base,owner,onProgress=()=>{},repair=false){
 await recoveryStep("owner_check",()=>ownerCheck(base,owner));
 let j;
 try{j=await recoveryStep("read_journal",()=>readMoveJournal(base))}catch(e){if(e.code==="invalid_json"||e.name==="SyntaxError")throw Error("moveRecoveryJournal");throw e}
 if(!j)return false;
 if(j.schema!==1||j.owner!==owner||!["active","committed","rolledBack","quarantined"].includes(j.status))throw Error("moveRecoveryJournal");
 if(j.status!=="active")return false;
 if(typeof j.path!=="string"||!j.path.split("/").filter(Boolean).every(journalId)||!journalId(j.parentId)||!Array.isArray(j.items)||!j.items.length||!Array.isArray(j.sourceOrder)||!Array.isArray(j.targetOrder)||!j.sourceOrder.every(journalId)||!j.targetOrder.every(journalId)||new Set(j.items.map(x=>x?.id)).size!==j.items.length||j.items.some(x=>!x||!journalId(x.id)||x.id===j.parentId||!["pending","copying","verified","cloud","moved","rollbackReady","restored"].includes(x.phase)||x.legacy!==undefined&&typeof x.legacy!=="boolean"))throw Error("moveRecoveryJournal");
 // A recovery record never grants cross-owner access; every ancestor and
 // repository manifest is checked before moving or deleting a directory.
 let scope=base;for(const part of j.path.split("/").filter(Boolean))scope=await recoveryStep("resolve_ancestor",()=>childRepositoryScope(scope,owner,part));
 const source=await recoveryStep("resolve_source",()=>scope.getDirectoryHandle(cfg.directory));
 // A missing destination cannot be recreated as proof of a successful rollback.
 // Only pre-deletion phases with every original source manifest still valid may
 // be closed automatically. Other phases retain the active journal for review.
 let targetScope,target;
 try{
  targetScope=await recoveryStep("resolve_destination",()=>childRepositoryScope(scope,owner,j.parentId));
  target=await recoveryStep("resolve_destination",()=>targetScope.getDirectoryHandle(cfg.directory));
 }catch(e){
  if(e.name!=="NotFoundError")throw e;
  const inspectSource=async(row)=>{
   if(row.legacy&&j.path)throw Error("moveRecoveryJournal");
   let physical=source;
   if(row.legacy){const {studyRoot}=await import("./study-store.js?v=0159");physical=await (await studyRoot(base,owner)).getDirectoryHandle(cfg.directory)}
   const dir=await physical.getDirectoryHandle(row.id);
   const manifest=await readJsonFile(await dir.getFileHandle(cfg.manifest));
   if(manifest.id!==row.id||manifest.owner!==owner||manifest.schema!==cfg.schema)throw Error("moveRecoveryOwnership");
  };
  const safe=j.items.every(row=>["pending","copying"].includes(row.phase));
  if(!safe)throw Object.assign(Error("moveRecoveryDestinationMissing"),{repairStage:"resolve_destination",cause:e});
  try{for(const row of j.items)await recoveryStep("verify_source",()=>inspectSource(row))}
  catch(cause){throw Object.assign(Error("moveRecoveryDestinationMissing"),{repairStage:"verify_source",cause})}
  // Archive the original journal before changing its terminal status.
  const archive=await base.getDirectoryHandle(".cluster-note-recovery",{create:true});
  const archiveName="relocation-"+(j.taskId&&/^[0-9a-f-]{36}$/.test(j.taskId)?j.taskId:crypto.randomUUID())+".json";
  try{await archive.getFileHandle(archiveName)}
  catch(err){if(err.name!=="NotFoundError")throw err;await write(archive,archiveName,JSON.stringify(j))}
  await repairDirectoryCache(base,owner,j,onProgress,false);
  j.status="rolledBack";
  await recoveryStep("finish_journal",()=>saveMoveJournal(base,j));
  return true;
 }
 const {recoverDirectory,repairDirectory,preserveRecoveryCopy,matchingSubset}=await import("./repository-relocate.js?v=0159");
 const remaining=()=>j.items.filter(x=>!["pending","restored"].includes(x.phase)).length;
 const publish=()=>{try{onProgress({phase:"rollback",done:remaining(),total:j.items.length})}catch{}};
 const inspect=async(dir,id)=>{
  let h;try{h=await dir.getDirectoryHandle(id)}catch(e){if(e.name==="NotFoundError")return {exists:false,valid:false};throw e}
  let m;try{m=await readJsonFile(await h.getFileHandle(cfg.manifest))}catch(e){if(e.name==="NotFoundError"||e.code==="invalid_json"||e.name==="SyntaxError")return {exists:true,valid:false};throw e}
  if(m.id!==id||m.owner!==owner||m.schema!==cfg.schema)throw Error("moveRecoveryOwnership");
  return {exists:true,valid:true};
 };
 // Validate all affected items first; don't partly repair an invalid journal.
 const plan=[];
 for(const row of [...j.items].reverse()){
  let physical=source;
  if(row.legacy){if(j.path)throw Error("moveRecoveryJournal");const {studyRoot}=await import("./study-store.js?v=0159");physical=await (await studyRoot(base,owner)).getDirectoryHandle(cfg.directory)}
  if(row.phase==="cloud"&&typeof physical.moveRepository!=="function")throw Error("moveRecoveryJournal");
  const a=await recoveryStep("inspect_source",()=>inspect(physical,row.id)),b=await recoveryStep("inspect_destination",()=>inspect(target,row.id));
  if(["pending","restored"].includes(row.phase)){
   if(!a.valid)throw Error("moveRecoveryMissing");
   if(b.exists){if(!repair||typeof physical.moveRepository==="function")throw Error("moveRollbackFailed");plan.push({row,physical,phase:"rollbackReady"})}
   continue;
  }
  if(!a.exists&&!b.exists)throw Error("moveRecoveryMissing");
  let phase=row.phase;
  if(["copying","rollbackReady"].includes(phase)||!b.exists){if(!a.valid)throw Error("moveRecoveryMissing")}
  else if(!b.valid){
   // Older rollback code could be interrupted while removing a target after
   // restoring its source. Only recover if every surviving target byte is
   // already present in the valid source. Never discard unique data.
   if(!repair||!a.valid||typeof physical.moveRepository==="function"||!await matchingSubset(await target.getDirectoryHandle(row.id),await physical.getDirectoryHandle(row.id)))throw Error("moveRecoveryMissing");
   phase="rollbackReady";
  }
  plan.push({row,physical,phase});
 }
 if(repair&&!/^[0-9a-f-]{36}$/.test(j.taskId||"")){j.taskId=crypto.randomUUID();await saveMoveJournal(base,j)}
 publish();
 for(const {row,physical,phase} of plan){
  const checkpoint=async next=>{if(next==="rollbackReady")row.phase=next;await saveMoveJournal(base,j)};
  if(repair){
   await repairDirectory(physical,target,row.id,phase,{
    preserve:async(dir,side)=>{
     // Reuse a previously checkpointed backup only after comparing every
     // surviving byte. A retry after partial cleanup need not allocate it twice.
     const prefix=j.taskId+"-"+row.id+"-"+side+"-";
     if(Array.isArray(j.recoveryCopies)){
      for(const previous of [...j.recoveryCopies].reverse()){
       if(previous?.id!==row.id||previous.side!==side||typeof previous.name!=="string"||!previous.name.startsWith(prefix)||!/^[0-9a-f-]{36}$/.test(previous.name.slice(prefix.length)))continue;
       let backup;try{backup=await (await base.getDirectoryHandle(".cluster-note-recovery")).getDirectoryHandle(previous.name)}catch(e){if(e.name==="NotFoundError")continue;throw e}
       if(await matchingSubset(dir,backup))return backup;
      }
     }
     const {name,backup,verify}=await preserveRecoveryCopy(base,dir,{id:row.id,side,taskId:j.taskId});
     // The durable journal identifies verified backups. If this write fails,
     // no ambiguous copy is removed; a later retry creates a new backup.
     if(!Array.isArray(j.recoveryCopies))j.recoveryCopies=[];
     j.recoveryCopies.push({id:row.id,side,name});await saveMoveJournal(base,j);if(!await verify())throw Error("moveRecoveryBackupFailed");return backup;
    },checkpoint
   });
  }else await recoverDirectory(physical,target,row.id,phase,checkpoint);
  row.phase="restored";await saveMoveJournal(base,j);publish();
 }
 const a=await recoveryStep("read_source_order",()=>readOrderState(source,owner)),b=await recoveryStep("read_destination_order",()=>readOrderState(target,owner));
 await recoveryStep("restore_source_order",()=>checkpointOrder(source,owner,j.sourceOrder,a.revision+1,a.compacted));
 await recoveryStep("restore_destination_order",()=>checkpointOrder(target,owner,j.targetOrder,b.revision+1,b.compacted));
 // Verify the two branches that the journal actually touched. A cache of
 // the restored topology can be reused without traversing unrelated subtrees.
 // If verification is impossible or differs, keep the safe full rebuild.
 await repairDirectoryCache(base,owner,j,onProgress);
 j.status="rolledBack";await recoveryStep("finish_journal",()=>saveMoveJournal(base,j));return true;
}
// Explicit owner-confirmed quarantine never changes repository contents.
export function quarantineRepositoryMove(root,owner,{confirm=false,reason="destination_missing"}={}){
 return structuralLock(async()=>{
  const disk=repositoryRoot(root);
  await recoveryStep("owner_check",()=>ownerCheck(disk,owner));
  if(confirm!==true)throw Error("moveRecoveryConfirmationRequired");
  const journal=await recoveryStep("read_journal",()=>readMoveJournal(disk));
  if(!journal||journal.status!=="active"||journal.owner!==owner||journal.schema!==1)throw Error("moveRecoveryJournal");
  if(typeof journal.path!=="string"||!journal.path.split("/").filter(Boolean).every(journalId)||!journalId(journal.parentId)||!Array.isArray(journal.items)||!journal.items.length||journal.items.some(x=>!journalId(x?.id)))throw Error("moveRecoveryJournal");
  const archive=await disk.getDirectoryHandle(".cluster-note-recovery",{create:true});
  const taskId=/^[0-9a-f-]{36}$/.test(journal.taskId||"")?journal.taskId:crypto.randomUUID();
  const name="quarantine-"+taskId+".json";
  const snapshot=JSON.stringify(journal);
  let existing;
  try{existing=await (await (await archive.getFileHandle(name)).getFile()).text()}
  catch(e){if(e.name!=="NotFoundError")throw e}
  if(existing!==undefined&&existing!==snapshot)throw Error("moveRecoveryArchiveConflict");
  if(existing===undefined)await recoveryStep("archive_journal",()=>write(archive,name,snapshot));
  // Never call this a rollback: source bytes may still be missing.
  journal.status="quarantined";journal.quarantine={archive:name,reason:"manual_"+(reason==="destination_missing"?"destination_missing":"unverified"),at:new Date().toISOString(),dataRestored:false};
  await recoveryStep("finish_journal",()=>saveMoveJournal(disk,journal));
  const identity=repositoryStorageIdentity(disk,owner);
  await clearBranchIndex(identity);await invalidateDirectory(identity).catch(()=>{});
  return {status:"quarantined",archive:name,dataRestored:false};
 });
}
export function recoverRepositoryMoves(root,owner,onProgress){return structuralLock(async()=>{const disk=repositoryRoot(root),recovered=await recoverMoveUnlocked(disk,owner,onProgress);const placement=await readPlacement(disk,owner);if(placement?.retired?.length){const cleanup=await cleanupRetiredLocked(disk,owner,undefined,placement).catch(()=>null);if(cleanup?.index.revision!==placement.revision&&cleanup?.index)await syncPlacementCache(disk,owner,placement,cleanup.index)}return recovered})}
export function repairRepositoryMoves(root,owner,onProgress){return structuralLock(()=>recoveryStep("validate_transaction",()=>recoverMoveUnlocked(repositoryRoot(root),owner,onProgress,true)))}
export function moveRepositoriesInto(root,owner,parentId,ids,{revision,signal,onProgress=()=>{}}={}){
 return structuralLock(async()=>{
  const check=()=>signal?.throwIfAborted(),publish=(phase,done,total,name="",detail)=>{try{onProgress({phase,done,total,name,detail})}catch{}};
  check();await ownerCheck(root,owner);
  // Never let the legacy physical relocation desynchronize an active logical index.
  if(await readPlacement(repositoryRoot(root),owner))throw Error("placement_physical_move_disabled");
  const disk=repositoryRoot(root);await recoverMoveUnlocked(disk,owner);
  const identity=repositoryStorageIdentity(root,owner),path=repositoryPath(root);
  if(revision!==undefined){const expected=await directoryIds(identity,path,revision);if(!expected.includes(parentId)||ids.some(id=>!expected.includes(id)))throw Error("manageOrderChanged")}
  const sourceRows=await scan(root,owner,false,{readOnly:true}),chosen=new Set(ids);
  if(!Array.isArray(ids)||!ids.length||chosen.size!==ids.length||chosen.has(parentId))throw Error("repoInvalid");
  const parent=sourceRows.find(r=>r.id===parentId);
  if(!parent||parent.repositoryType==="Map")throw Error("repoInvalid");
  const selected=sourceRows.filter(r=>chosen.has(r.id));
  if(selected.length!==chosen.size)throw Error("manageOrderChanged");
  const targetScope=await childRepositoryScope(root,owner,parentId),targetRows=await scan(targetScope,owner,false,{readOnly:true});
  if(targetRows.some(r=>chosen.has(r.id)))throw Error("manageOrderChanged");
  const source=await root.getDirectoryHandle(cfg.directory),target=await targetScope.getDirectoryHandle(cfg.directory,{create:true});
  const sourceState=await readOrderState(source,owner),targetState=await readOrderState(target,owner);
  const {relocateDirectory}=await import("./repository-relocate.js?v=0159"),undo=[];
  const journal={schema:1,owner,taskId:crypto.randomUUID(),status:"active",path,parentId,sourceOrder:sourceState.order,targetOrder:targetState.order,items:selected.map(row=>({id:row.id,legacy:source.repositoryKind?.(row.id)==="Map",phase:"pending"}))};
  await saveMoveJournal(disk,journal);
  let done=0,ordersTouched=false;
  publish("moving",0,selected.length);
  try{
   for(const row of selected){
    check();publish("moving",done,selected.length,row.name);
    const physical=source.physicalParent?.(row.id)||source;
    const legacy=source.repositoryKind?.(row.id)==="Map";
    const owned=await ownRepository(root,owner,row.id);
    let marked=false;
    try{
     if(legacy&&owned.m.repositoryType!=="Map"){await write(owned.dir,cfg.manifest,JSON.stringify({...owned.m,repositoryType:"Map"}));marked=true}
     const item=journal.items.find(x=>x.id===row.id);
     const rollback=await relocateDirectory(physical,target,row.id,check,{checkpoint:async phase=>{item.phase=phase;await saveMoveJournal(disk,journal)},onProgress:detail=>publish("moving",done,selected.length,row.name,detail)});
     if(legacy)source.setLegacyMap(row.id,false);
     undo.push(async()=>{await rollback();if(legacy)source.setLegacyMap(row.id,true);if(marked){const dir=await physical.getDirectoryHandle(row.id);await write(dir,cfg.manifest,JSON.stringify(owned.m))}});
    }catch(e){if(marked&&e.message!=="moveRollbackFailed"){const dir=await physical.getDirectoryHandle(row.id);await write(dir,cfg.manifest,JSON.stringify(owned.m))}throw e}
    publish("moving",++done,selected.length,row.name);check();
   }
   ordersTouched=true;
   // Preserve unknown/damaged entries from the existing ordering sidecar.
   await checkpointOrder(source,owner,reconcileOrder(sourceState.order.filter(id=>!chosen.has(id)),[...sourceRows.filter(r=>!chosen.has(r.id)).map(r=>r.id),...sourceState.order.filter(id=>!chosen.has(id))]),sourceState.revision+1,sourceState.compacted);
   check();
   await checkpointOrder(target,owner,[...reconcileOrder(targetState.order,[...targetRows.map(r=>r.id),...targetState.order.filter(id=>!chosen.has(id))]),...selected.map(r=>r.id)],targetState.revision+1,targetState.compacted);
   check();journal.status="committed";await saveMoveJournal(disk,journal);
  }catch(e){
   // A lost response to the final journal write is ambiguous. Do not undo an
   // already committed batch; the persisted marker decides on recovery.
   if(journal.status==="committed")throw Error("moveRollbackFailed");
   let failed=e.message==="moveRollbackFailed";
   publish("rollback",done,selected.length);
   for(const rollback of undo.reverse()){try{await rollback();publish("rollback",--done,selected.length)}catch{failed=true}}
   if(ordersTouched){try{const a=await readOrderState(source,owner),b=await readOrderState(target,owner);await checkpointOrder(source,owner,sourceState.order,a.revision+1,a.compacted);await checkpointOrder(target,owner,targetState.order,b.revision+1,b.compacted)}catch{failed=true}}
   if(failed)throw Error("moveRollbackFailed");
   journal.status="rolledBack";await saveMoveJournal(disk,journal);
   throw e;
  }finally{
   await clearBranchIndex(identity);
   await invalidateDirectory(identity).catch(()=>{});
  }
  return {ids:selected.map(r=>r.id),parentId,path};
 });
}

