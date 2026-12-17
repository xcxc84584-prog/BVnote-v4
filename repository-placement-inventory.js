/* Read-only legacy repository inventory for explicit placement migration.
 * No directory creation, renames, deletions, or manifest writes.
 */
import {validatePlacementIndex} from "./repository-placement.js?v=0156";
import {readJsonFile} from "./storage-json.js?v=0156";
import {readOrderState} from "./repository-order.js?v=0156";
const REPO=/^repo_[0-9a-f-]{36}$/;
const fail=code=>{throw Error(code)};
export async function inventoryLegacyRepositories(root,owner,{directoryName="repositories",manifestName="repository.json",signal,onProgress=()=>{},maxRepositories=100000,readOrder=readOrderState,includeStudy=false}={}){
 if(typeof owner!=="string"||!owner)fail("placement_owner_required");
 const disk=root.placementPhysicalRoot??root;
 const entries=[],seen=new Set(),queue=[{scope:disk,parentId:null,path:[]}];
 if(includeStudy){
  try{queue.push({scope:await disk.getDirectoryHandle("cluster-study"),parentId:null,path:[],storageOrigin:"study"})}
  catch(e){if(e.name!=="NotFoundError")throw e}
 }
 let visited=0;
 while(queue.length){
  signal?.throwIfAborted();
  const {scope,parentId,path,storageOrigin}=queue.shift();
  let base;
  try{base=await scope.getDirectoryHandle(directoryName)}
  catch(e){if(e.name==="NotFoundError")continue;throw e}
  const children=[];
  for await(const [id,handle] of base.entries()){
   signal?.throwIfAborted();
   if(handle.kind==="directory"&&REPO.test(id))children.push([id,handle]);
  }
  if(!children.length)continue;
  const state=await readOrder(base,owner);
  if(state.damaged)fail("placement_order_damaged");
  const records=[];
  for(const [id,handle] of children){
   signal?.throwIfAborted();
   if(seen.has(id))fail("placement_duplicate_repository_id");
   if(++visited>maxRepositories)fail("placement_inventory_limit");
   let manifest;
   try{manifest=await readJsonFile(await handle.getFileHandle(manifestName))}
   catch(e){throw Object.assign(Error("placement_manifest_unreadable"),{cause:e,repositoryId:id})}
   if(manifest.id!==id||manifest.owner!==owner)fail("placement_physical_identity_mismatch");
   seen.add(id);
   records.push({id,handle,manifest});
  }
  // Match the legacy list's saved order, followed by its timestamp fallback.
  const rank=new Map(state.order.map((id,i)=>[id,i]));
  records.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity)||
   String(b.manifest.updatedAt||"").localeCompare(String(a.manifest.updatedAt||""))||a.id.localeCompare(b.id));
  for(const {id,handle} of records){
   const storagePath=[...path,id];
   entries.push({id,parentId,storagePath,revision:0,...(storageOrigin?{storageOrigin}:{})});
   queue.push({scope:handle,parentId:id,path:storagePath,storageOrigin});
   onProgress({visited,id});
  }
 }
 const index={schema:1,revision:0,entries};
 validatePlacementIndex(index);
 return index;
}
