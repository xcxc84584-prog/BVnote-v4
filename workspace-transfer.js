import {CORE} from "./linkcore.js?v=0040";
import {markDirty,validEntry} from "./workspace-index.js?v=0040";
const C=CORE.workspace;
async function read(dir,name){return (await dir.getFileHandle(name)).getFile()}
async function optional(dir,name){try{return await read(dir,name)}catch(e){if(e.name==="NotFoundError")return null;throw e}}
async function equal(a,b){if(a.size!==b.size)return false;for(let i=0;i<a.size;i+=C.packSheet.verifyChunkBytes){const end=i+C.packSheet.verifyChunkBytes,[x,y]=await Promise.all([a.slice(i,end).arrayBuffer(),b.slice(i,end).arrayBuffer()]);const u=new Uint8Array(x),v=new Uint8Array(y);if(u.some((b,j)=>b!==v[j]))return false}return true}
async function writeVerified(dir,name,data){const existing=await optional(dir,name);if(existing){if(!await equal(existing,data))throw Error("destinationConflict");return}const h=await dir.getFileHandle(name,{create:true}),w=await h.createWritable();try{await w.write(data);await w.close()}catch(e){try{await w.abort()}catch{}throw e}if(!await equal(await read(dir,name),data))throw Error("verificationFailed")}
export async function transferEntries({source,sourceEntries,sourceFiles,destination,rows,onRemoved=()=>{}}){
 if(source===destination||source.isSameEntry&&await source.isSameEntry(destination))throw Error("sameDirectory");
 const dstEntries=await destination.getDirectoryHandle(C.entries,{create:true}),dstFiles=await destination.getDirectoryHandle(CORE.repositories.files,{create:true});
 await markDirty(destination);await markDirty(source);
 const moved=[],failed=[],cleanup=[];
 for(const r of rows){try{
  const name=r.id+".json",meta=await read(sourceEntries,name),actual=JSON.parse(await meta.text());
  if(!validEntry(actual,name)||JSON.stringify(actual)!==JSON.stringify(r))throw Error("sourceChanged");
  if(r.kind===C.kinds.file){const blob=await read(sourceFiles,r.id);if(blob.size!==r.size)throw Error("sourceSize");await writeVerified(dstFiles,r.id,blob)}
  await writeVerified(dstEntries,name,meta);
  await sourceEntries.removeEntry(name);moved.push(r.id);onRemoved(r);
  if(r.kind===C.kinds.file)try{await sourceFiles.removeEntry(r.id)}catch{cleanup.push(r.id)}
 }catch{failed.push(r.id)}}
 return {moved,failed,cleanup};
}
