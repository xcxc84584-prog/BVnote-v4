/* Read-only resolver for stable logical repository IDs.
 * Legacy physical paths remain authoritative until explicit migration.
 */
import {validatePlacementIndex} from "./repository-placement.js?v=0157";
const ID=/^repo_[0-9a-f-]{36}$/;
const fail=code=>{throw Error(code)};
export function placementEntry(index,id){
 const byId=validatePlacementIndex(index);
 const entry=byId.get(id);
 if(!entry)fail("placement_repository_not_found");
 return entry;
}
export async function resolvePhysicalRepository(root,index,id,options){return resolvePhysicalEntry(root,placementEntry(index,id),options)}
// Call only with an entry obtained from a validated placement snapshot.
export async function resolvePhysicalEntry(root,entry,{directoryName="repositories",manifestName="repository.json",owner,readManifest}={}){
 const id=entry.id;
 if(!Array.isArray(entry.storagePath)||!entry.storagePath.length||entry.storagePath.at(-1)!==id)
   fail("placement_invalid_storage_path");
 if(typeof readManifest!=="function")fail("placement_manifest_reader_required");
 let scope=root.placementPhysicalRoot??root;
 if(entry.storageOrigin==="study")scope=await scope.getDirectoryHandle("cluster-study");
 for(const part of entry.storagePath){
   if(!ID.test(part))fail("placement_invalid_storage_path");
   const base=await scope.getDirectoryHandle(directoryName);
   scope=await base.getDirectoryHandle(part);
 }
 const manifest=await readManifest(await scope.getFileHandle(manifestName));
 if(!manifest||manifest.id!==id||manifest.owner!==owner)
   fail("placement_physical_identity_mismatch");
 return {directory:scope,manifest:entry.storageOrigin==="study"&&entry.storagePath.length===1?{...manifest,repositoryType:"Map"}:manifest,entry};
}
export function physicalChildrenPath(parentPath,id){
 if(!Array.isArray(parentPath)||parentPath.some(part=>!ID.test(part))||!ID.test(id))
   fail("placement_invalid_storage_path");
 return [...parentPath,id];
}
