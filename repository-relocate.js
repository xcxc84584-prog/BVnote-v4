// Provider-neutral relocation; cloud folders retain their provider IDs.
// On local storage the complete verified destination is retained until the
// source is removed. Rollback never deletes the only verified copy.
import {writeStorageFile} from "./storage-json.js?v=0159";
import {CORE} from "./linkcore.js?v=0159";
const optional=async(base,name)=>{try{return await base.getDirectoryHandle(name)}catch(e){if(e.name!=="NotFoundError")throw e;return null}};
async function equalFiles(a,b,check){
 if(a.size!==b.size)return false;
 const chunk=1024*1024;
 for(let i=0;i<a.size;i+=chunk){check();const x=new Uint8Array(await a.slice(i,i+chunk).arrayBuffer()),y=new Uint8Array(await b.slice(i,i+chunk).arrayBuffer());if(x.some((v,j)=>v!==y[j]))return false}
 return true;
}
async function copy(source,target,check,progress=()=>{}){
 for await(const [name,entry] of source.entries()){
  check();
  if(entry.kind==="directory"){await copy(entry,await target.getDirectoryHandle(name,{create:true}),check,progress);continue}
  const value=await entry.getFile();
  let prior;try{prior=await (await target.getFileHandle(name)).getFile()}catch(e){if(e.name!=="NotFoundError")throw e}
  if(prior){if(!await equalFiles(value,prior,check))throw Error("moveRollbackFailed");progress(value.size);continue}
  await writeStorageFile(target,name,value);
  if(!await equalFiles(value,await (await target.getFileHandle(name)).getFile(),check))throw Error("moveVerificationFailed");
  progress(value.size);
 }
}
async function verifyTree(source,target,check){
 const entries=new Map();for await(const [n,h] of target.entries())entries.set(n,h);
 for await(const [n,h] of source.entries()){
  check();const other=entries.get(n);if(!other||h.kind!==other.kind)return false;entries.delete(n);
  if(h.kind==="directory"){if(!await verifyTree(h,other,check))return false}
  else if(!await equalFiles(await h.getFile(),await other.getFile(),check))return false;
 }
 return entries.size===0;
}
async function measure(dir,check,result={files:0,bytes:0}){
 for await(const [,entry] of dir.entries()){check();if(entry.kind==="directory")await measure(entry,check,result);else{result.files++;result.bytes+=(await entry.getFile()).size}}
 return result;
}
// Existing files must be a matching subset before any recovery writes. An
// external edit or ambiguous partial file is preserved for manual recovery.
export async function matchingSubset(partial,complete){
 const entries=new Map();for await(const [n,h] of complete.entries())entries.set(n,h);
 for await(const [n,h] of partial.entries()){const other=entries.get(n);if(!other||h.kind!==other.kind)return false;
  if(h.kind==="directory"){if(!await matchingSubset(h,other))return false}
  else if(!await equalFiles(await h.getFile(),await other.getFile(),()=>{}))return false}
 return true;
}
// Mobile file-system providers may reject recursive directory removal even
// when individual file and empty-folder removal works. Only use recursive
// trash for providers explicitly advertising that capability. Keep manifests
// until the contents have been removed; checkpoints make cleanup resumable.
export async function recoveryStep(stage,fn){
 try{return await fn()}catch(e){if(e&&typeof e==="object"&&!e.repairStage)e.repairStage=stage;throw e}
}
async function removeContents(dir,reference){
 const list=[];for await(const [name,entry] of dir.entries())list.push([name,entry]);
 list.sort(([a],[b])=>Number(a===CORE.repositories.manifest)-Number(b===CORE.repositories.manifest));
 for(const [name,entry] of list){
  // Verify every surviving entry against the retained copy before removal.
  // A concurrently added/changed entry must not be deleted.
  if(entry.kind==="directory"){
   const other=await reference.getDirectoryHandle(name);
   await removeContents(entry,other);await dir.removeEntry(name);
  }else{
   const other=await reference.getFileHandle(name);
   if(!await equalFiles(await entry.getFile(),await other.getFile(),()=>{}))throw Error("moveRollbackFailed");
   await dir.removeEntry(name);
  }
 }
}
async function removeVerified(parent,id,reference,stage){
 return recoveryStep(stage,async()=>{
  const dir=await optional(parent,id);if(!dir)return;
  if(!await matchingSubset(dir,reference))throw Error("moveRollbackFailed");
  if(parent.supportsRecursiveTrash===true){await parent.removeEntry(id,{recursive:true});return}
  await removeContents(dir,reference);
  await parent.removeEntry(id);
 });
}
// Explicit local repair preserves divergent bytes in a separate verified recovery copy.
// The authoritative side is selected by the durable transaction phase, not timestamps.
export async function repairDirectory(from,to,id,phase,{preserve,checkpoint=async()=>{}}){
 if(typeof from.moveRepository==="function")return recoverDirectory(from,to,id,phase,checkpoint);
 const source=await optional(from,id),target=await optional(to,id);
 if(!source&&!target)throw Error("moveRecoveryMissing");
 if(!target)return;
 if(phase==="copying"||phase==="rollbackReady"){
  if(!source)throw Error("moveRecoveryMissing");
  let retained=source;
  if(!await matchingSubset(target,source)){
   retained=await recoveryStep("backup_target",()=>preserve(target,"target"));
   // Preserve returns only after complete verification. Retain the original
   // if the journal/backup checkpoint cannot be persisted.
   await checkpoint();
  }
  await recoveryStep("checkpoint",()=>checkpoint("rollbackReady"));await removeVerified(to,id,retained,"cleanup_target");return;
 }
 if(source&&!await matchingSubset(source,target)){
  const retained=await recoveryStep("backup_source",()=>preserve(source,"source"));await recoveryStep("checkpoint",()=>checkpoint());
  await removeVerified(from,id,retained,"cleanup_source");
 }
 // Re-read the source because a previous attempt may have left a partial tree.
 const restored=await optional(from,id)||await from.getDirectoryHandle(id,{create:true});
 await recoveryStep("restore_source",()=>copy(target,restored,()=>{}));
 await recoveryStep("verify_source",async()=>{if(!await verifyTree(target,restored,()=>{}))throw Error("moveRollbackFailed")});
 await recoveryStep("checkpoint",()=>checkpoint("rollbackReady"));await removeVerified(to,id,restored,"cleanup_target");
}
export async function preserveRecoveryCopy(root,dir,{id,side,taskId}){
 // Never overwrite a previous attempt, even after a crash.
 const recovery=await root.getDirectoryHandle(".cluster-note-recovery",{create:true});
 const name=taskId+"-"+id+"-"+side+"-"+crypto.randomUUID();
 const backup=await recovery.getDirectoryHandle(name,{create:true});
 await copy(dir,backup,()=>{});
 if(!await verifyTree(dir,backup,()=>{}))throw Error("moveRecoveryBackupFailed");
 return {name,backup,verify:()=>verifyTree(dir,backup,()=>{})};
}
// Called only after validating the journal, ownership and physical destination.
export async function recoverDirectory(from,to,id,phase,checkpoint=async()=>{}){
 const source=await optional(from,id),target=await optional(to,id);
 if(!target){if(!source)throw Error("moveRollbackFailed");return}
 if(typeof from.moveRepository==="function"){
  if(source)throw Error("moveRollbackFailed");
  await checkpoint();await to.moveRepository(id,from);return;
 }
 if(phase==="copying"||phase==="rollbackReady"){
  if(!source||!await matchingSubset(target,source))throw Error("moveRollbackFailed");
  await recoveryStep("checkpoint",()=>checkpoint("rollbackReady"));await removeVerified(to,id,source,"cleanup_target");return;
 }
 // Target was byte-verified before source deletion. Keep it until restoration
 // has itself been verified, including after an interrupted rollback.
 if(source&&!await matchingSubset(source,target))throw Error("moveRollbackFailed");
 const restored=source||await from.getDirectoryHandle(id,{create:true});
 await recoveryStep("restore_source",()=>copy(target,restored,()=>{}));
 await recoveryStep("verify_source",async()=>{if(!await verifyTree(target,restored,()=>{}))throw Error("moveRollbackFailed")});
 await recoveryStep("checkpoint",()=>checkpoint("rollbackReady"));await removeVerified(to,id,restored,"cleanup_target");
}
export async function relocateDirectory(from,to,id,check=()=>{},{checkpoint=async()=>{},onProgress=()=>{}}={}){
 check();const source=await from.getDirectoryHandle(id);
 if(await optional(to,id))throw Error("manageOrderChanged");
 if(typeof from.moveRepository==="function"){
  await checkpoint("cloud");onProgress({stage:"cloud"});
  try{await from.moveRepository(id,to)}catch(e){
   // A lost HTTP response is not proof the server failed to move the folder.
   try{const current=await optional(to,id);
   if(!current||!source.isSameEntry||!await source.isSameEntry(current)||await optional(from,id))throw e;
   }catch(cause){throw Object.assign(Error("moveRollbackFailed"),{cause})}
  }
  // A resolved cloud API call is not sufficient evidence that the source
  // disappeared. Keep the journal recoverable until both locations agree.
  const cloudTarget=await optional(to,id),cloudSource=await optional(from,id);
  if(!cloudTarget||cloudSource||!source.isSameEntry||!await source.isSameEntry(cloudTarget))throw Error("moveRollbackFailed");
  try{await checkpoint("moved")}catch(cause){throw Object.assign(Error("moveRollbackFailed"),{cause})}
  return async()=>{
   const current=await optional(to,id);
   if(!current||!source.isSameEntry||!await source.isSameEntry(current)||await optional(from,id))throw Error("moveRollbackFailed");
   try{await to.moveRepository(id,from)}catch(e){const restored=await optional(from,id);if(!restored||!await source.isSameEntry(restored)||await optional(to,id))throw e}
  };
 }
 // Native local directory handles lack a portable reparent API. Copy and
 // verify all bytes before touching the source; cancel is checked per file.
 onProgress({stage:"scan"});const totals=await measure(source,check);let files=0,bytes=0;
 await checkpoint("copying");
 const target=await to.getDirectoryHandle(id,{create:true});
 let verified=false;
 try{
  await copy(source,target,check,n=>{files++;bytes+=n;onProgress({stage:"copy",files,bytes,totalFiles:totals.files,totalBytes:totals.bytes})});onProgress({stage:"verify",files,bytes,totalFiles:totals.files,totalBytes:totals.bytes});if(!await verifyTree(source,target,check))throw Error("moveVerificationFailed");check();await checkpoint("verified");verified=true;
  await removeVerified(from,id,target,"cleanup_source");
  // Never report success while both physical locations still contain the repository.
  // Retain the verified destination and the recovery journal if the source persists.
  if(await optional(from,id))throw Error("moveRollbackFailed");
  if(!await optional(to,id))throw Error("moveRecoveryMissing");
  await checkpoint("moved");
 }catch(e){
  try{
   if(verified){const current=await optional(from,id);if(current&&!await matchingSubset(current,target))throw Error("moveRollbackFailed");const restored=current||await from.getDirectoryHandle(id,{create:true});await copy(target,restored,()=>{});if(!await verifyTree(target,restored,()=>{}))throw Error("moveRollbackFailed")}
   const retained=await optional(from,id);if(!retained)throw Error("moveRollbackFailed");
   await checkpoint("rollbackReady");await removeVerified(to,id,retained,"cleanup_target");
  }catch(rollback){throw Object.assign(Error("moveRollbackFailed"),{cause:rollback})}
  throw e;
 }
 return async()=>{
  if(await optional(from,id))throw Error("moveRollbackFailed");
  const restored=await from.getDirectoryHandle(id,{create:true});
  await copy(target,restored,()=>{});if(!await verifyTree(target,restored,()=>{}))throw Error("moveRollbackFailed");
  await checkpoint("rollbackReady");await removeVerified(to,id,restored,"cleanup_target");
 };
}

