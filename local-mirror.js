import {CORE} from "./linkcore.js?v=0157";
import {childRepositoryScope,workspaceDirectory} from "./repositories.js?v=0157";
import {readPlacement} from "./repository-placement-store.js?v=0157";
import {sameValue} from "./sync-conflicts.js?v=0157";
import {readJsonFile,writeStorageFile} from "./storage-json.js?v=0157";
import {validEntry,markDirty,compareEntries} from "./workspace-index.js?v=0157";
import {createWorkspaceLocal} from "./workspace-local.js?v=0157";
import {createLocalStore} from "./local-store.js?v=0157";
import {createSyncSession} from "./sync-session.js?v=0157";
import {syncStream} from "./sync-snapshot.js?v=0157";
import {SyncCancelled,checkSyncCancel} from "./sync-cancel.js?v=0157";
import {readRateKBps} from "./foreground-performance.js?v=0157";
const R=CORE.repositories,W=CORE.workspace,A=CORE.agentAPI,C=CORE.storageProvider,M=C.mirror;
const validId=id=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
const conflict=()=>Object.assign(Error("mirror_conflict"),{mirrorBlocked:true});
const missing=()=>Object.assign(Error("mirror_missing"),{mirrorBlocked:true});
function check(ctx){ctx.signal?.throwIfAborted();if(!ctx.valid())throw Error("storage_context_changed");checkSyncCancel(ctx.shouldStop)}
async function optional(fn){try{return await fn()}catch(e){if(e.name==="NotFoundError")return null;throw e}}
async function json(dir,name){const f=await optional(()=>dir.getFileHandle(name));return f?readJsonFile(f):null}
async function empty(dir){for await(const _ of dir.entries())return false;return true}
async function exclusiveJson(dir,name,value){if(typeof dir.createExclusiveFile!=="function")throw Error("exclusive_create_required");await dir.createExclusiveFile(name,JSON.stringify(value));if(!sameValue(await json(dir,name),value))throw conflict()}
export function rememberMirrorBinding(local,remote,storage=globalThis.localStorage){
 if(local?.provider!==C.providers.local||remote?.provider!==C.providers.cloud||local.owner!==remote.owner||!storage)throw conflict();
 const key=M.mappingKey+"."+JSON.stringify([local.owner,local.rootId]),saved=storage.getItem(key);if(saved!==null&&saved!==remote.rootId)throw conflict();
 if(saved===null)storage.setItem(key,remote.rootId);return true
}
// Only create missing manifests in empty directories. Never reinterpret an unrelated directory.
export async function mirrorPath({localRoot,remoteRoot,owner,container,create,ctx}){
 const ids=container.split("/");if(!ids.length||ids.length>A.maxDepth||ids.some(id=>!id.startsWith("repo_")||!validId(id.slice(5))))throw conflict();
 let local=localRoot,remote=remoteRoot;check(ctx);
 const lm=await json(local,CORE.storage.manifest);if(lm?.owner!==owner||lm.schema!==CORE.schema)throw conflict();
 let rm=await json(remote,CORE.storage.manifest);if(!rm){if(!create)throw missing();if(!await empty(remote))throw conflict();check(ctx);await exclusiveJson(remote,CORE.storage.manifest,{owner,schema:CORE.schema});rm=await json(remote,CORE.storage.manifest)}
 if(rm?.owner!==owner||rm.schema!==CORE.schema)throw conflict();
 const localPlacement=await readPlacement(localRoot,owner),remotePlacement=await readPlacement(remoteRoot,owner);
 if(!!localPlacement!==!!remotePlacement)throw conflict();
 let localScope=localRoot,remoteScope=remoteRoot,depth=0;for(const id of ids){check(ctx);
  if(localPlacement){local=await workspaceDirectory(localScope,owner,id);localScope=await childRepositoryScope(localScope,owner,id)}
  else local=await (await local.getDirectoryHandle(R.directory)).getDirectoryHandle(id);
  const source=await json(local,R.manifest);if(source?.id!==id||source.owner!==owner||source.schema!==R.schema)throw conflict();
  // A logical cloud root must already contain this exact logical route.
  // Never create an unindexed physical directory as a substitute.
  if(remotePlacement){
   remote=await workspaceDirectory(remoteScope,owner,id);
   remoteScope=await childRepositoryScope(remoteScope,owner,id);
   phase(ctx,"path",++depth,ids.length);continue;
  }
  const parent=await optional(()=>remote.getDirectoryHandle(R.directory));if(!parent&&!create)throw missing();const p=parent||await remote.getDirectoryHandle(R.directory,{create:true});
  const existing=await optional(()=>p.getDirectoryHandle(id));if(!existing&&!create)throw missing();remote=existing||await p.getDirectoryHandle(id,{create:true});
  const target=await json(remote,R.manifest);if(!target){if(!create)throw missing();if(!await empty(remote))throw conflict();check(ctx);const {avatar,...copy}=source;await exclusiveJson(remote,R.manifest,copy)}else if(target.owner!==owner||target.id!==id||target.schema!==R.schema)throw conflict();phase(ctx,"path",++depth,ids.length)
 }
 const get=async(base,name,make)=>{const d=await optional(()=>base.getDirectoryHandle(name));return d|| (make?await base.getDirectoryHandle(name,{create:true}):null)};
 const entry=remotePlacement?.entries.find(e=>e.id===ids.at(-1));
 if(entry?.storageOrigin==="study")throw conflict();
 const remoteContainer=entry?entry.storagePath.join("/"):container;
 return {local,remote,remoteContainer,localEntries:await get(local,W.entries,false),localFiles:await get(local,R.files,false),remoteEntries:await get(remote,W.entries,create),remoteFiles:await get(remote,R.files,create)}
}
function phase(ctx,key,done=null,total=null){ctx.phase?.(key,done,total);ctx.onProgress?.({detail:{key,done,total}})}
async function rows(dir,ctx,side){
 const result=new Map(),entries=[],listKey=side==="local"?"localList":"remoteList",readKey=side==="local"?"localRead":"remoteRead";
 phase(ctx,listKey,0);if(dir)for await(const [name,h] of dir.entries()){check(ctx);if(h.kind==="file"&&name.endsWith(".json"))entries.push([name,h]);phase(ctx,listKey,entries.length)}
 let done=0;phase(ctx,readKey,0,entries.length);
 // Bound in-flight reads and drain a batch before propagating failure. No background reads after disposal.
 for(let i=0;i<entries.length;i+=C.io.parallel){check(ctx);const batch=entries.slice(i,i+C.io.parallel);const results=await Promise.allSettled(batch.map(async ([name,h])=>{check(ctx);const raw=await h.getFile({useListedMetadata:side==="remote"}),v=JSON.parse(await raw.text());check(ctx);if(!validEntry(v,name)||!validId(v.id)||typeof v.pinned!=="boolean"||v.kind===W.kinds.file&&(!Number.isSafeInteger(v.size)||v.size>A.transferMaxBytes))throw conflict();phase(ctx,readKey,++done,entries.length);return v}));for(const r of results){if(r.status==="rejected")throw r.reason;if(result.has(r.value.id))throw conflict();result.set(r.value.id,r.value)}}
 return result
}
async function file(dir,row,ctx){if(!dir)throw conflict();check(ctx);const h=await dir.getFileHandle(row.id),v=await h.getFile({expectedSize:row.size,chainId:ctx.chainId,shouldStop:()=>check(ctx),onProgress:p=>ctx.onProgress?.({attachment:p})});if(v.size!==row.size)throw conflict();return v}
export async function equalBlobs(a,b,ctx){if(!(a instanceof Blob)||!(b instanceof Blob)||a.size!==b.size)return false;for(let p=0;p<a.size;p+=A.chunkBytes){check(ctx);const x=new Uint8Array(await a.slice(p,p+A.chunkBytes).arrayBuffer()),y=new Uint8Array(await b.slice(p,p+A.chunkBytes).arrayBuffer());if(x.some((v,i)=>v!==y[i]))return false}return true}
async function compareBoth(local,remote,dirs,ctx){let count=0;const shared=[...local].filter(([id])=>remote.has(id));phase(ctx,"compare",0,shared.length);for(const [id,l] of shared){check(ctx);const r=remote.get(id);if(!sameValue(l,r))throw conflict();if(l.kind===W.kinds.file&&!await equalBlobs(await file(dirs.localFiles,l,ctx),await file(dirs.remoteFiles,r,ctx),ctx))throw conflict();phase(ctx,"compare",++count,shared.length)}return count}
export async function stageMirrorPush({store,descriptor,container,dirs,ctx}){
 const local=await rows(dirs.localEntries,ctx,"local"),remote=await rows(dirs.remoteEntries,ctx,"remote"),reused=await compareBoth(local,remote,dirs,ctx);
 // Never flush another chat's pending operations through this source mapping.
 const summary=await store.summary(descriptor);if(summary.pendingCount>C.localCommit.maxOperations)throw conflict();
 const pending=await store.pending(descriptor);if(pending.length!==summary.pendingCount)throw conflict();
 let checked=0;phase(ctx,"pending",0,pending.length);for(const p of pending){check(ctx);const row=local.get(p.id);if(p.container!==container||p.action!=="create"||!row||!["messages","attachments"].includes(p.kind))throw conflict();
  if(p.kind==="messages"&&!sameValue(p.payload,row))throw conflict();
  if(p.kind==="attachments"&&(row.kind!==W.kinds.file||!await equalBlobs(p.payload,await file(dirs.localFiles,row,ctx),ctx)))throw conflict();phase(ctx,"pending",++checked,pending.length)
 }
 const bridge=createWorkspaceLocal({descriptor,container,store,record:ctx.record,valid:ctx.valid});let staged=0,left=0,budget=C.localCommit.maxOperations-summary.pendingCount;
 const candidates=[...local.values()].filter(row=>!remote.has(row.id)).sort(compareEntries);let examined=0;phase(ctx,"stage",0,candidates.length);for(const row of candidates){check(ctx);
  const known=await store.get(descriptor,"messages",container,row.id);if(known?.pending){if(!sameValue(known.value,row))throw conflict();phase(ctx,"stage",++examined,candidates.length);continue}if(known)throw conflict(); // do not resurrect a previously confirmed/deleted ID
  const cost=row.kind===W.kinds.file?2:1;if(cost>budget){left+=cost;phase(ctx,"stage",++examined,candidates.length);continue}
  await bridge.append(row,row.kind===W.kinds.file?await file(dirs.localFiles,row,ctx):undefined);budget-=cost;staged++;phase(ctx,"stage",++examined,candidates.length);ctx.onProgress?.({reused,downloaded:0,remaining:C.localCommit.maxOperations-budget})
 }
 return {staged,left,reused}
}
async function writeLocalNew(dir,name,value,ctx){check(ctx);const h=await optional(()=>dir.getFileHandle(name));if(h)throw conflict();check(ctx);await writeStorageFile(dir,name,value)}
// Pull adds missing entries only. Attachment bytes are written and verified before publishing their message JSON.
export async function importMirrorPull({dirs,ctx}){
 const local=await rows(dirs.localEntries,ctx,"local"),remote=await rows(dirs.remoteEntries,ctx,"remote");await compareBoth(local,remote,dirs,ctx);
 let merged=0,bytes=0;const started=performance.now(),newRows=[...remote.values()].filter(r=>!local.has(r.id)).sort(compareEntries);
 phase(ctx,"import",0,newRows.length);if(!newRows.length)return {merged,bytes};
 const entries=dirs.localEntries||await dirs.local.getDirectoryHandle(W.entries,{create:true}),files=dirs.localFiles||await dirs.local.getDirectoryHandle(R.files,{create:true});
 check(ctx);await markDirty(dirs.local);
 for(const row of newRows){check(ctx);if(await optional(()=>entries.getFileHandle(row.id+".json")))throw conflict();
  if(row.kind===W.kinds.file){const incoming=await file(dirs.remoteFiles,row,ctx),prior=await optional(()=>files.getFileHandle(row.id));if(prior){if(!await equalBlobs(await prior.getFile(),incoming,ctx))throw conflict()}else{await writeLocalNew(files,row.id,incoming,ctx);if(!await equalBlobs(await (await files.getFileHandle(row.id)).getFile(),incoming,ctx))throw conflict()}bytes+=incoming.size}
  if(!sameValue(await json(dirs.remoteEntries,row.id+".json"),row))throw conflict();await writeLocalNew(entries,row.id+".json",JSON.stringify(row),ctx);if(!sameValue(await json(entries,row.id+".json"),row))throw conflict();merged++;phase(ctx,"import",merged,newRows.length);ctx.onProgress?.({merged,downloaded:merged})
 }
 const durationMs=performance.now()-started;ctx.record?.("storage",M.events.import,{ok:true,count:merged,bytes,durationMs:Math.round(durationMs),KBps:Math.round(readRateKBps(bytes,durationMs)||0)});return {merged,bytes}
}
// Lazy connection uses existing OAuth credentials only. The current local workspace remains authoritative.
export function createLocalMirrorSession({connect,getWorkspace,getToken,record=()=>{},storage,createStore=createLocalStore,createSession=createSyncSession}){
 let active=null,disposed=false,descriptor=null,state={running:false,blocked:false,reason:null},controller=null;
 async function run(mode,options={}){
  if(disposed||active)return {skipped:true,reason:"sync_busy"};const w=getWorkspace(mode);if(!w)return {skipped:true,reason:"sync_busy"};
  controller=new AbortController();const signal=controller.signal,chainId=options.chainId??crypto.randomUUID(),emit=(kind,event,detail={})=>{if(w.valid()&&!disposed)try{record(kind,event,{...detail,chainId})}catch{}},ctx={signal,chainId,valid:()=>!disposed&&w.valid(),shouldStop:options.shouldStop,onProgress:options.onProgress,record:emit};let v=null,session=null,store=null,dirs=null,staged=null,dirty=false,lastPhase=null,phaseStart=performance.now();const finishPhase=ok=>{if(lastPhase)emit("storage",M.events.phase,{operation:lastPhase,ok,durationMs:Math.round(performance.now()-phaseStart)})};ctx.phase=key=>{if(key!==lastPhase){finishPhase(true);lastPhase=key;phaseStart=performance.now()}};
  state={running:true,blocked:false,reason:null};active=Promise.resolve().then(async()=>{try{
   options.onProgress?.({stage:"prepare",completed:0,total:mode==="pull"?3:4});check(ctx);phase(ctx,"connect");const started=performance.now();v=await connect(w.descriptor.owner,{signal,chainId});check(ctx);if(!v)throw Error("reauthorize");const target=v.descriptor;emit("storage",M.events.connect,{ok:true,durationMs:Math.round(performance.now()-started)});store=createStore();phase(ctx,"capability");
   session=createSession({descriptor:target,store,record:emit,getToken,automatic:()=>false,streams:()=>[syncStream("messages",dirs?.remoteContainer??w.container)],prepare:async ({mode:direction})=>{try{
    check(ctx);rememberMirrorBinding(w.descriptor,target,storage);descriptor=target;v.root.ctx?.invalidateCaches?.();const t=performance.now();phase(ctx,"path",0,w.container.split("/").length);dirs=await mirrorPath({localRoot:w.root,remoteRoot:v.root,owner:target.owner,container:w.container,create:direction!=="pull",ctx});
    if(direction!=="pull"){staged=await stageMirrorPush({store,descriptor:target,container:dirs.remoteContainer,dirs,ctx})}
    emit("storage",M.events.prepare,{ok:true,count:staged?.staged??0,durationMs:Math.round(performance.now()-t)});return {}
   }catch(e){if(e.mirrorBlocked)return {blocked:true,reason:e.message};throw e}},finish:async ({mode:direction})=>{try{if(direction==="pull"||direction==="sync"){dirty=true;v.root.ctx?.invalidateCaches?.();return {...await importMirrorPull({dirs,ctx}),partial:!!staged?.left,unstaged:staged?.left??0}}return {partial:!!staged?.left,unstaged:staged?.left??0}}catch(e){if(e.mirrorBlocked)return {blocked:true,reason:e.message};throw e}}});
   const result=await session[mode]({...options,shouldStop:()=>signal.aborted||!!options.shouldStop?.()});finishPhase(!result.blocked&&!result.cancelled&&!result.skipped);lastPhase=null;state={running:false,blocked:!!result.blocked,reason:result.reason??null};return result
  }catch(e){if(e instanceof SyncCancelled)return {cancelled:true,reason:"sync_cancelled"};if(e.mirrorBlocked||e.message==="reauthorize"||e.message==="mirror_login_required"||e.message===C.errors.conflict){const reason=e.message===C.errors.conflict?"mirror_conflict":e.message;state={running:false,blocked:true,reason};return {blocked:true,reason}}throw e}
  finally{finishPhase(false);if(session)await session.dispose().catch(()=>{});else if(store)await store.close().catch(()=>{});v?.dispose();try{await w.release({refresh:dirty})}catch{emit("storage",M.events.import,{ok:false})}state={...state,running:false};controller=null;active=null}});return active
 }
 return {mirror:true,push:opts=>run("push",opts),pull:opts=>run("pull",opts),sync:opts=>run("sync",opts),get descriptor(){return descriptor},get status(){return {...state}},async dispose(){disposed=true;controller?.abort();try{await active}catch{}}}
}
