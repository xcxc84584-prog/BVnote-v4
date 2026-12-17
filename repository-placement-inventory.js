/* Read-only legacy repository inventory for explicit placement migration.
 * No directory creation, renames, deletions, or manifest writes.
 */
import {validatePlacementIndex} from "./repository-placement.js?v=0155";
import {readJsonFile} from "./storage-json.js?v=0155";
const REPO=/^repo_[0-9a-f-]{36}$/;
const fail=code=>{throw Error(code)};
export async function inventoryLegacyRepositories(root,owner,{directoryName="repositories",manifestName="repository.json",signal,onProgress=()=>{},maxRepositories=100000}={}){
 if(typeof owner!=="string"||!owner)fail("placement_owner_required");
 const entries=[],seen=new Set(),queue=[{scope:root,parentId:null,path:[]}];
 let visited=0;
 while(queue.length){
  signal?.throwIfAborted();
  const {scope,parentId,path}=queue.shift();
  let base;
  try{base=await scope.getDirectoryHandle(directoryName)}
  catch(e){if(e.name==="NotFoundError")continue;throw e}
  const children=[];
  for await(const [id,handle] of base.entries()){
   signal?.throwIfAborted();
   if(handle.kind==="directory"&&REPO.test(id))children.push([id,handle]);
  }
  children.sort(([a],[b])=>a.localeCompare(b));
  for(const [id,handle] of children){
   signal?.throwIfAborted();
   if(seen.has(id))fail("placement_duplicate_repository_id");
   if(++visited>maxRepositories)fail("placement_inventory_limit");
   let manifest;
   try{manifest=await readJsonFile(await handle.getFileHandle(manifestName))}
   catch(e){throw Object.assign(Error("placement_manifest_unreadable"),{cause:e,repositoryId:id})}
   if(manifest.id!==id||manifest.owner!==owner)fail("placement_physical_identity_mismatch");
   seen.add(id);
   const storagePath=[...path,id];
   entries.push({id,parentId,storagePath,revision:0});
   queue.push({scope:handle,parentId:id,path:storagePath});
   onProgress({visited,id});
  }
 }
 const index={schema:1,revision:0,entries};
 validatePlacementIndex(index);
 return index;
}
