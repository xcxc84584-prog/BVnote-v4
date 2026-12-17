// Durable local deletion guard. A complete verified snapshot is written before
// the first destructive operation. Recovery restores an interrupted deletion;
// committed deletions only remove the retained snapshot.
import {readJsonFile,writeStorageFile} from "./storage-json.js?v=0152";
import {CORE} from "./linkcore.js?v=0152";
const prefix=".cluster-note-delete-";
const marker=".delete-transaction.json";
const idPattern=/^repo_[0-9a-f-]{36}$/;
const optional=async(dir,name)=>{try{return await dir.getDirectoryHandle(name)}catch(e){if(e.name==="NotFoundError")return null;throw e}};
async function equal(a,b){
 if(a.size!==b.size)return false;
 for(let i=0;i<a.size;i+=1048576){
  const x=new Uint8Array(await a.slice(i,i+1048576).arrayBuffer());
  const y=new Uint8Array(await b.slice(i,i+1048576).arrayBuffer());
  if(x.some((v,j)=>v!==y[j]))return false;
 }
 return true;
}
async function copy(source,target,{skipMarker=false}={}){
 for await(const [name,entry] of source.entries()){
  if(skipMarker&&name===marker)continue;
  if(entry.kind==="directory"){await copy(entry,await target.getDirectoryHandle(name,{create:true}));continue}
  const file=await entry.getFile();
  let existing;try{existing=await (await target.getFileHandle(name)).getFile()}catch(e){if(e.name!=="NotFoundError")throw e}
  if(existing){if(!await equal(file,existing))throw Error("deleteRecoveryConflict")}
  else await writeStorageFile(target,name,file);
 }
}
async function verify(source,target,{skipMarker=false}={}){
 const entries=new Map();for await(const [name,entry] of target.entries())if(!(skipMarker&&name===marker))entries.set(name,entry);
 for await(const [name,entry] of source.entries()){
  if(skipMarker&&name===marker)continue;
  const other=entries.get(name);if(!other||entry.kind!==other.kind)return false;
  entries.delete(name);
  if(entry.kind==="directory"){if(!await verify(entry,other))return false}
  else if(!await equal(await entry.getFile(),await other.getFile()))return false;
 }
 return entries.size===0;
}
async function removeContents(dir,{skipMarker=false}={}){
 const entries=[];for await(const entry of dir.entries())entries.push(entry);
 for(const [name,handle] of entries){
  if(skipMarker&&name===marker)continue;
  if(handle.kind==="directory"){await removeContents(handle);await dir.removeEntry(name)}
  else await dir.removeEntry(name);
 }
}
async function readTransaction(backup,owner,id){
 const f=await backup.getFileHandle(marker),data=await readJsonFile(f);
 if(data?.schema!==1||data.owner!==owner||data.id!==id||!["prepared","committed"].includes(data.phase))throw Error("deleteRecoveryConflict");
 return data;
}
export async function recoverInterruptedDeletes(base,owner){
 const names=[];
 for await(const [name,handle] of base.entries())if(handle.kind==="directory"&&name.startsWith(prefix))names.push(name);
 const recovered=[];
 for(const name of names){
  const id=name.slice(prefix.length);if(!idPattern.test(id))throw Error("deleteRecoveryConflict");
  const backup=await base.getDirectoryHandle(name);
  let tx;
  try{tx=await readTransaction(backup,owner,id)}catch(e){if(e.name==="NotFoundError")throw Error("deleteRecoveryIncompleteBackup");throw e}
  if(tx.phase==="prepared"){
   const source=await base.getDirectoryHandle(id,{create:true});
   await copy(backup,source,{skipMarker:true});
   if(!await verify(backup,source,{skipMarker:true}))throw Error("deleteRecoveryConflict");
   recovered.push(id);
  }
  await removeContents(backup);await base.removeEntry(name);
 }
 return recovered;
}
export async function guardedDelete(base,owner,id){
 if(!idPattern.test(id))throw Error("repoInvalid");
 await recoverInterruptedDeletes(base,owner);
 const source=await base.getDirectoryHandle(id);
 const manifest=await readJsonFile(await source.getFileHandle(CORE.repositories.manifest));
 if(manifest.owner!==owner||manifest.id!==id||manifest.schema!==CORE.repositories.schema)throw Error("mismatch");
 const backup=await base.getDirectoryHandle(prefix+id,{create:true});
 // An incomplete backup is never considered safe to delete against.
 await copy(source,backup);
 if(!await verify(source,backup))throw Error("deleteVerificationFailed");
 await writeStorageFile(backup,marker,JSON.stringify({schema:1,id,owner,phase:"prepared"}));
 // Only remove a verified snapshot. Any interruption before the committed
 // marker causes a conservative restoration on the next access.
 await removeContents(source);
 await base.removeEntry(id);
 await writeStorageFile(backup,marker,JSON.stringify({schema:1,id,owner,phase:"committed"}));
 try{await removeContents(backup);await base.removeEntry(prefix+id)}catch{}
 return "guarded_local";
}
