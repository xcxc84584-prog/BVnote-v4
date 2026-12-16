// Provider-neutral relocation; cloud folders retain their provider IDs.
// On local storage the complete verified destination is retained until the
// source is removed. Rollback never deletes the only verified copy.
import {writeStorageFile} from "./storage-json.js?v=0146";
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
async function matchingSubset(partial,complete){
 const entries=new Map();for await(const [n,h] of complete.entries())entries.set(n,h);
 for await(const [n,h] of partial.entries()){const other=entries.get(n);if(!other||h.kind!==other.kind)return false;
  if(h.kind==="directory"){if(!await matchingSubset(h,other))return false}
  else if(!await equalFiles(await h.getFile(),await other.getFile(),()=>{}))return false}
 return true;
}
// Called only after validating the journal, ownership and physical destination.
export async function recoverDirectory(from,to,id,phase,checkpoint=async()=>{}){
 const source=await optional(from,id),target=await optional(to,id);
 if(!target){if(!source)throw Error("moveRollbackFailed");return}
 if(typeof from.moveRepository==="function"){
  if(source)throw Error("moveRollbackFailed");
  await checkpoint();await to.moveRepository(id,from);return;
 }
 if(phase==="copying"){
  if(!source||!await matchingSubset(target,source))throw Error("moveRollbackFailed");
  await to.removeEntry(id,{recursive:true});return;
 }
 // Target was byte-verified before source deletion. Keep it until restoration
 // has itself been verified, including after an interrupted rollback.
 if(source&&!await matchingSubset(source,target))throw Error("moveRollbackFailed");
 const restored=source||await from.getDirectoryHandle(id,{create:true});
 await copy(target,restored,()=>{});
 if(!await verifyTree(target,restored,()=>{}))throw Error("moveRollbackFailed");
 await checkpoint();await to.removeEntry(id,{recursive:true});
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
  await from.removeEntry(id,{recursive:true});await checkpoint("moved");
 }catch(e){
  try{
   if(verified){const restored=await from.getDirectoryHandle(id,{create:true});await copy(target,restored,()=>{});if(!await verifyTree(target,restored,()=>{}))throw Error("moveRollbackFailed")}
   await to.removeEntry(id,{recursive:true});
  }catch(rollback){throw Object.assign(Error("moveRollbackFailed"),{cause:rollback})}
  throw e;
 }
 return async()=>{
  if(await optional(from,id))throw Error("moveRollbackFailed");
  const restored=await from.getDirectoryHandle(id,{create:true});
  await copy(target,restored,()=>{});if(!await verifyTree(target,restored,()=>{}))throw Error("moveRollbackFailed");
  await to.removeEntry(id,{recursive:true});
 };
}
