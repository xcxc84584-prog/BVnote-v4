/* Single logical move coordinator for card/table actions.
 * No physical directory is copied, renamed or deleted.
 */
import {readPlacement} from "./repository-placement-store.js?v=0155";
import {moveRepositoriesByReference,readLogicalRepositoryView} from "./repositories.js?v=0155";
const fail=code=>{throw Error(code)};
export async function prepareLogicalMove(root,owner,sourceParentId,destinationId,ids,{signal}={}){
 signal?.throwIfAborted();
 const index=await readPlacement(root,owner);
 if(!index)fail("placement_not_initialized");
 if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)fail("placement_invalid_move");
 const source=await readLogicalRepositoryView(root,owner,sourceParentId,{signal});
 const selected=new Set(source.rows.map(row=>row.id));
 if(ids.some(id=>!selected.has(id)))fail("placement_source_changed");
 if(ids.includes(destinationId))fail("placement_invalid_move");
 const destination=await readLogicalRepositoryView(root,owner,destinationId,{signal});
 if(!destination)fail("placement_repository_not_found");
 const expectedRevisions=Object.fromEntries(index.entries.filter(entry=>ids.includes(entry.id)).map(entry=>[entry.id,entry.revision]));
 return {sourceParentId,destinationId,ids:[...ids],expectedRevisions,revision:index.revision};
}
export async function commitLogicalMove(root,owner,prepared,{signal}={}){
 signal?.throwIfAborted();
 const current=await readPlacement(root,owner);
 if(!current||current.revision!==prepared.revision)fail("placement_revision_conflict");
 return moveRepositoriesByReference(root,owner,prepared.destinationId,prepared.ids,{expectedRevisions:prepared.expectedRevisions,signal});
}
