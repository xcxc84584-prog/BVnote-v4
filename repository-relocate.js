// Provider-neutral relocation; cloud folders retain their provider IDs.
// On local storage the complete verified destination is retained until the
// source is removed. Rollback never deletes the only verified copy.
import {writeStorageFile} from "./storage-json.js?v=0143";
const optional=async(base,name)=>{try{return await base.getDirectoryHandle(name)}catch(e){if(e.name!=="NotFoundError")throw e;return null}};
async function equalFiles(a,b,check){
 if(a.size!==b.size)return false;
 const chunk=1024*1024;
 for(let i=0;i<a.size;i+=chunk){check();const x=new Uint8Array(await a.slice(i,i+chunk).arrayBuffer()),y=new Uint8Array(await b.slice(i,i+chunk).arrayBuffer());if(x.some((v,j)=>v!==y[j]))return false}
 return true;
}
async function copy(source,target,check){
 for await(const [name,entry] of source.entries()){
  check();
  if(entry.kind==="directory"){await copy(entry,await target.getDirectoryHandle(name,{create:true}),check);continue}
  const value=await entry.getFile();
  await writeStorageFile(target,name,value);
  if(!await equalFiles(value,await (await target.getFileHandle(name)).getFile(),check))throw Error("moveVerificationFailed");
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
export async function relocateDirectory(from,to,id,check=()=>{}){
 check();const source=await from.getDirectoryHandle(id);
 if(await optional(to,id))throw Error("manageOrderChanged");
 if(typeof from.moveRepository==="function"){
  try{await from.moveRepository(id,to)}catch(e){
   // A lost HTTP response is not proof the server failed to move the folder.
   const current=await optional(to,id);
   if(!current||!source.isSameEntry||!await source.isSameEntry(current)||await optional(from,id))throw e;
  }
  return async()=>{
   const current=await optional(to,id);
   if(!current||!source.isSameEntry||!await source.isSameEntry(current)||await optional(from,id))throw Error("moveRollbackFailed");
   try{await to.moveRepository(id,from)}catch(e){const restored=await optional(from,id);if(!restored||!await source.isSameEntry(restored)||await optional(to,id))throw e}
  };
 }
 // Native local directory handles lack a portable reparent API. Copy and
 // verify all bytes before touching the source; cancel is checked per file.
 const target=await to.getDirectoryHandle(id,{create:true});
 let verified=false;
 try{
  await copy(source,target,check);if(!await verifyTree(source,target,check))throw Error("moveVerificationFailed");check();verified=true;
  await from.removeEntry(id,{recursive:true});
 }catch(e){
  try{
   if(verified){const restored=await from.getDirectoryHandle(id,{create:true});await copy(target,restored,()=>{})}
   await to.removeEntry(id,{recursive:true});
  }catch(rollback){throw Object.assign(Error("moveRollbackFailed"),{cause:rollback})}
  throw e;
 }
 return async()=>{
  if(await optional(from,id))throw Error("moveRollbackFailed");
  const restored=await from.getDirectoryHandle(id,{create:true});
  await copy(target,restored,()=>{});
  await to.removeEntry(id,{recursive:true});
 };
}
