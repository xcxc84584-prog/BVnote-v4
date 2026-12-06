import {CORE} from "./linkcore.js?v=0111";
import {markDirty,validEntry,compareEntries,readIndex,commitDelta} from "./workspace-index.js?v=0111";
const C=CORE.workspace;
async function read(dir,name){return (await dir.getFileHandle(name)).getFile()}
async function optional(dir,name){try{return await read(dir,name)}catch(e){if(e.name==="NotFoundError")return null;throw e}}
async function equal(a,b,onBytes=()=>{}){if(a.size!==b.size)return false;for(let i=0;i<a.size;i+=C.packSheet.verifyChunkBytes){const end=Math.min(a.size,i+C.packSheet.verifyChunkBytes),[x,y]=await Promise.all([a.slice(i,end).arrayBuffer(),b.slice(i,end).arrayBuffer()]);const u=new Uint8Array(x),v=new Uint8Array(y);if(u.some((b,j)=>b!==v[j]))return false;onBytes(end-i)}return true}
async function writeVerified(dir,name,data,onWrite=()=>{},onVerify=()=>{}){const existing=await optional(dir,name);if(existing){if(!await equal(existing,data,onVerify))throw Error("destinationConflict");onWrite(data.size);return}const h=await dir.getFileHandle(name,{create:true}),w=await h.createWritable();try{for(let i=0;i<data.size;i+=C.packSheet.verifyChunkBytes){const chunk=data.slice(i,Math.min(data.size,i+C.packSheet.verifyChunkBytes));await w.write(chunk);onWrite(chunk.size)}await w.close()}catch(e){try{await w.abort()}catch{}try{const partial=await read(dir,name);if(partial.size===0&&data.size>0)await dir.removeEntry(name)}catch{}throw e}if(!await equal(await read(dir,name),data,onVerify))throw Error("verificationFailed")}
export const transferWeight=r=>C.batch.itemOverheadBytes+2*(r.kind===C.kinds.file?r.size:0);
export async function transferEntries({source,sourceEntries,sourceFiles,destination,rows,onRemoved=()=>{},onProgress=()=>{}}){
 if(source===destination||source.isSameEntry&&await source.isSameEntry(destination))throw Error("sameDirectory");
 const ordered=[...rows].sort(compareEntries),total=ordered.reduce((n,r)=>n+transferWeight(r),0),moved=[],failed=[],cleanup=[],destinationChanges=new Map();
 let processed=0,work=0,done=0,last=0;
 const report=(phase,r,force=false)=>{const now=Date.now();if(!force&&now-last<C.batch.progressUpdateMs)return;last=now;try{onProgress({phase,name:r?.name||r?.text?.slice(0,80)||"",processed,totalItems:ordered.length,moved:moved.length,failed:failed.length,percent:Math.min(C.batch.progressComplete-1,total?Math.floor((done+work)*C.batch.progressComplete/total):0)})}catch{}};
 report("packPreparing",null,true);
 const dstEntries=await destination.getDirectoryHandle(C.entries,{create:true}),dstFiles=await destination.getDirectoryHandle(CORE.repositories.files,{create:true});
 const destinationIndex=await readIndex(destination,dstEntries);await markDirty(destination);await markDirty(source);
 for(const r of ordered){work=0;try{
  const name=r.id+".json",meta=await read(sourceEntries,name),actual=JSON.parse(await meta.text());
  if(!validEntry(actual,name)||JSON.stringify(actual)!==JSON.stringify(r))throw Error("sourceChanged");
  const oldMeta=await optional(dstEntries,name);if(oldMeta&&!await equal(oldMeta,meta))throw Error("destinationConflict");
  if(r.kind===C.kinds.file){const blob=await read(sourceFiles,r.id);if(blob.size!==r.size)throw Error("sourceSize");report("packWrite",r,true);await writeVerified(dstFiles,r.id,blob,n=>{work+=n;report("packWrite",r)},n=>{work+=n;report("packVerify",r)})}
  report("packVerify",r,true);await writeVerified(dstEntries,name,meta);destinationChanges.set(r.id,r);
  report("packRemove",r,true);await sourceEntries.removeEntry(name);moved.push(r.id);onRemoved(r);
  if(r.kind===C.kinds.file)try{await sourceFiles.removeEntry(r.id)}catch{cleanup.push(r.id)}
 }catch{failed.push(r.id)}finally{done+=transferWeight(r);work=0;processed++;report("packRemove",r,true)}}
 report("packIndex",null,true);let indexUpdated=false;
 if(!destinationIndex.failed){try{const map=new Map(destinationIndex.rows.map(r=>[r.id,r]));for(const [id,r] of destinationChanges)map.set(id,r);await commitDelta(destination,destinationIndex.state,destinationChanges,[...map.values()].sort(compareEntries));indexUpdated=true}catch{}}
 return {moved,failed,cleanup,indexUpdated};
}
