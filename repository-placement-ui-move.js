/* Single logical move coordinator for card/table actions.
 * The prepare phase is a read-only snapshot; commit revalidates under the
 * repository structural lock. No physical directory is relocated.
 */
import {readPlacement} from "./repository-placement-store.js?v=0156";
import {validatePlacementIndex,planLogicalMove} from "./repository-placement.js?v=0156";
import {moveRepositoriesByReference,readLogicalRepositoryView} from "./repositories.js?v=0156";
const fail=code=>{throw Error(code)};
export function planPreparedLogicalMove(index,sourceParentId,destinationId,ids){
 const byId=validatePlacementIndex(index);
 if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)fail("placement_invalid_move");
 if(destinationId===null||!byId.has(destinationId))fail("placement_repository_not_found");
 if(ids.some(id=>!byId.has(id)||byId.get(id).parentId!==sourceParentId))fail("placement_source_changed");
 const expectedRevisions=Object.fromEntries(ids.map(id=>[id,byId.get(id).revision]));
 // Reject self moves, cycles, and no-ops before the UI presents confirmation.
 planLogicalMove(index,ids,destinationId,expectedRevisions);
 return {sourceParentId,destinationId,ids:[...ids],expectedRevisions,revision:index.revision};
}
export async function prepareLogicalMove(root,owner,sourceParentId,destinationId,ids,{signal}={}){
 signal?.throwIfAborted();
 const index=await readPlacement(root,owner);
 if(!index)fail("placement_not_initialized");
 const prepared=planPreparedLogicalMove(index,sourceParentId,destinationId,ids);
 // Verify destination is still physically readable and owned by this user.
 await readLogicalRepositoryView(root,owner,destinationId,{signal});
 signal?.throwIfAborted();
 // The verification must not silently mix two index generations.
 const latest=await readPlacement(root,owner);
 if(!latest||latest.revision!==prepared.revision)fail("placement_revision_conflict");
 return prepared;
}
export async function commitLogicalMove(root,owner,prepared,{signal}={}){
 signal?.throwIfAborted();
 if(!prepared||!Array.isArray(prepared.ids))fail("placement_invalid_move");
 const current=await readPlacement(root,owner);
 if(!current||current.revision!==prepared.revision)fail("placement_revision_conflict");
 const verified=planPreparedLogicalMove(current,prepared.sourceParentId,prepared.destinationId,prepared.ids);
 if(JSON.stringify(verified.expectedRevisions)!==JSON.stringify(prepared.expectedRevisions))fail("placement_revision_conflict");
 return moveRepositoriesByReference(root,owner,prepared.destinationId,prepared.ids,{expectedRevisions:verified.expectedRevisions,signal});
}
