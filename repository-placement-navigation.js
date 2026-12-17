/* Opt-in logical navigation projection.
 * Resolve every row by immutable physical identity, but display it under
 * exactly one logical parent. No production navigation is switched yet.
 */
import {validatePlacementIndex} from "./repository-placement.js?v=0155";
import {resolvePhysicalRepository} from "./repository-placement-resolver.js?v=0155";
import {readJsonFile} from "./storage-json.js?v=0155";
import {CORE} from "./linkcore.js?v=0155";
const fail=code=>{throw Error(code)};
export function logicalBreadcrumb(index,id){
 const byId=validatePlacementIndex(index);
 if(id===null)return [];
 const chain=[],seen=new Set();
 for(let current=id;current!==null;){
  if(seen.has(current))fail("placement_cycle");
  seen.add(current);
  const entry=byId.get(current);
  if(!entry)fail("placement_repository_not_found");
  chain.push(entry.id);
  current=entry.parentId;
 }
 return chain.reverse();
}
export async function listLogicalRepositories(root,owner,index,parentId=null,{signal,readManifest=readJsonFile}={}){
 const byId=validatePlacementIndex(index);
 if(index.owner!==owner)fail("placement_owner_or_revision");
 if(parentId!==null&&!byId.has(parentId))fail("placement_repository_not_found");
 const children=index.entries.filter(entry=>entry.parentId===parentId);
 const rows=[];
 for(const entry of children){
  signal?.throwIfAborted();
  const {manifest:m}=await resolvePhysicalRepository(root,index,entry.id,{
   directoryName:CORE.repositories.directory,manifestName:CORE.repositories.manifest,
   owner,readManifest
  });
  if(m.schema!==CORE.repositories.schema)fail("placement_schema_mismatch");
  rows.push({
   id:entry.id,name:m.name,description:m.description,icon:m.icon,
   createdAt:m.createdAt,updatedAt:m.updatedAt,hasAvatar:m.avatar===CORE.repositories.avatar,
   ...(m.repositoryType==="Map"?{repositoryType:"Map"}:{}),
   logicalParentId:parentId
  });
 }
 return rows;
}

/* Virtual scope for existing Chat/Map readers. It exposes the verified
 * physical repository's child directory while keeping logical ancestry
 * in the placement index. This does not change the production scope yet.
 */
export async function logicalRepositoryScope(root,owner,index,id,{readManifest=readJsonFile}={}){
 if(index.owner!==owner)fail("placement_owner_or_revision");
 const {directory,manifest,entry}=await resolvePhysicalRepository(root,index,id,{
  directoryName:CORE.repositories.directory,manifestName:CORE.repositories.manifest,
  owner,readManifest
 });
 if(manifest.schema!==CORE.repositories.schema)fail("placement_schema_mismatch");
 const scope={
  getDirectoryHandle(name,options){
   if(name!==CORE.repositories.directory)fail("placement_invalid_scope");
   return directory.getDirectoryHandle(name,options);
  },
  queryPermission(options){return directory.queryPermission?.(options)??Promise.resolve("granted")},
  requestPermission(options){return directory.requestPermission?.(options)??Promise.resolve("granted")}
 };
 return {scope,directory,manifest,entry,breadcrumb:logicalBreadcrumb(index,id)};
}
