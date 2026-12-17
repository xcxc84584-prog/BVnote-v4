/* Explicit migration preflight. Read-only until the caller confirms
 * that the inventory is complete and invokes initializePlacement.
 */
import {inventoryLegacyRepositories} from "./repository-placement-inventory.js?v=0156";
import {readPlacement,initializePlacement} from "./repository-placement-store.js?v=0156";
import {resolvePhysicalRepository} from "./repository-placement-resolver.js?v=0156";
import {readJsonFile} from "./storage-json.js?v=0156";
import {CORE} from "./linkcore.js?v=0156";
const fail=code=>{throw Error(code)};
export async function preflightPlacementMigration(root,owner,{signal,onProgress}={}){
 const rootManifest=await readJsonFile(await root.getFileHandle(CORE.storage.manifest));
 if(rootManifest.owner!==owner||rootManifest.schema!==CORE.schema)fail("placement_root_owner_mismatch");
 if(await readPlacement(root,owner))fail("placement_already_initialized");
 const index=await inventoryLegacyRepositories(root,owner,{
   directoryName:CORE.repositories.directory,manifestName:CORE.repositories.manifest,signal,onProgress
 });
 for(const entry of index.entries){
   signal?.throwIfAborted();
   const found=await resolvePhysicalRepository(root,index,entry.id,{
     directoryName:CORE.repositories.directory,manifestName:CORE.repositories.manifest,
     owner,readManifest:readJsonFile
   });
   if(found.manifest.schema!==CORE.repositories.schema)fail("placement_schema_mismatch");
 }
 return index;
}
export async function initializeFromLegacyInventory(root,owner,index,{confirmed=false}={}){
 if(!confirmed)fail("placement_confirmation_required");
 // Re-scan at commit time to reject stale, incomplete or reordered inventories.
 const fresh=await preflightPlacementMigration(root,owner);
 const sort=entries=>[...entries].sort((a,b)=>a.id.localeCompare(b.id));
 if(JSON.stringify(sort(fresh.entries))!==JSON.stringify(sort(index?.entries||[])))
   fail("placement_inventory_changed");
 return initializePlacement(root,owner,fresh,async()=>{
   // Revalidation occurs while holding the structural write lock.
   // This protects local structural operations, not remote writers.
   const latest=await preflightPlacementMigration(root,owner);
   if(JSON.stringify(sort(latest.entries))!==JSON.stringify(sort(fresh.entries)))
     fail("placement_inventory_changed");
 });
}
