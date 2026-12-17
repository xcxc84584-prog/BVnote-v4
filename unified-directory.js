import {CORE} from "./linkcore.js?v=0156";
import {registeredStorageDescriptor,registerStorageRoot} from "./storage-provider.js?v=0156";
import {limits} from "./study-model.js?v=0156";
import {studyRoot} from "./study-store.js?v=0156";
const folder=CORE.repositories.directory;
async function optional(dir,key){
 try{return await dir.getDirectoryHandle(key)}
 catch(e){if(e.name!=="NotFoundError")throw e;return null}
}
function overlay(handle,overrides){
 return new Proxy(handle,{get(target,name){
  if(Object.hasOwn(overrides,name))return overrides[name];
  const v=target[name];return typeof v==="function"?v.bind(target):v;
 }});
}
// Only the manager sees this view. Backups, pairing and ordinary storage retain
// their original root identities. Resolve legacy maps by physical origin.
export async function directoryView(base,owner){
 if(!registeredStorageDescriptor(base)||!await optional(base,limits.folder))return null;
 const maps=await studyRoot(base,owner),source=await optional(maps,folder);
 if(!source)return null;
 const ids=new Set();
 for await(const [id,dir] of source.entries())if(dir.kind==="directory"&&/^repo_[a-f0-9-]{36}$/.test(id))ids.add(id);
 if(!ids.size)return null;
 const normal=await optional(base,folder),rootIds=new Set(ids);
 if(normal)for await(const [id,dir] of normal.entries())if(dir.kind==="directory"&&/^repo_[0-9a-f-]{36}$/.test(id)){if(ids.has(id))throw Error("repoInvalid");rootIds.add(id)}
 const root=overlay(base,{placementPhysicalRoot:base,async getDirectoryHandle(name,options){
  if(name!==folder)return base.getDirectoryHandle(name,options);
  const main=await base.getDirectoryHandle(folder,{create:true});
  return overlay(main,{
   repositoryKind:id=>ids.has(id)?"Map":undefined,
   physicalParent:id=>ids.has(id)?source:main,
   setLegacyMap:(id,value)=>value?ids.add(id):ids.delete(id),
   async *entries(){yield* main.entries();for await(const entry of source.entries())if(ids.has(entry[0]))yield entry},
   getDirectoryHandle(id,opts){return (ids.has(id)?source:main).getDirectoryHandle(id,opts)},
   async removeEntry(id,opts){await (ids.has(id)?source:main).removeEntry(id,opts);ids.delete(id)}
  });
 }});
 const d=registeredStorageDescriptor(base);
 registerStorageRoot(root,{...d,rootId:JSON.stringify(["combined",d.rootId])});
 return {root,base,maps,ids,rootIds};
}
