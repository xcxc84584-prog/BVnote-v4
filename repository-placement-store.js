/* Opt-in logical placement persistence.
 * Two immutable generations + a small head pointer allow recovery after
 * interrupted writes. No legacy repository directories are changed.
 */
import {readJsonFile,writeStorageFile} from "./storage-json.js?v=0157";
import {validatePlacementIndex,planLogicalMove} from "./repository-placement.js?v=0157";
import {structuralLock} from "./task-scheduler.js?v=0157";
export const PLACEMENT_HEAD=".cluster-note-placement-head.json";
const HEAD=PLACEMENT_HEAD;
const SLOT=n=>".cluster-note-placement-"+n+".json";
const invalid=code=>{throw Error(code)};
const snapshotDigest=index=>JSON.stringify(index);
async function optionalJson(dir,name){
  try{return await readJsonFile(await dir.getFileHandle(name))}
  catch(e){if(e.name==="NotFoundError")return null;throw e}
}
function checked(index,owner){
  if(index?.owner!==owner || !Number.isSafeInteger(index?.revision) || index.revision<0)
    invalid("placement_owner_or_revision");
  validatePlacementIndex(index);
  return index;
}
export async function readPlacement(root,owner){
  const head=await optionalJson(root,HEAD);
  if(!head)return null;
  // Cloud storage supports version-conditional writes of a single snapshot.
  if(head.format==="snapshot")return checked(head.index,owner);
  if(head.schema!==1 || head.owner!==owner || ![0,1].includes(head.slot) ||
      !Number.isSafeInteger(head.revision) || head.revision<0)
    invalid("placement_head_invalid");
  const index=await optionalJson(root,SLOT(head.slot));
  if(!index)invalid("placement_snapshot_missing");
  checked(index,owner);
  if(index.revision!==head.revision)invalid("placement_revision_mismatch");
  if(head.digest!==undefined && head.digest!==snapshotDigest(index))invalid("placement_snapshot_integrity");
  return index;
}
async function initializePlacementUnlocked(root,owner,index,verify){
  if(verify)await verify();
  // Initialization is explicit and never guesses existing physical paths.
  if(await optionalJson(root,HEAD))invalid("placement_already_initialized");
  const first=checked({...index,owner,schema:1,revision:0},owner);
  if(typeof root.createExclusiveFile==="function"){
    await root.createExclusiveFile(HEAD,JSON.stringify({format:"snapshot",index:first}));
    return first;
  }
  await writeStorageFile(root,SLOT(0),JSON.stringify(first));
  await writeStorageFile(root,HEAD,JSON.stringify({schema:1,owner,slot:0,revision:0,digest:snapshotDigest(first)}));
  return first;
}
async function commitPlacementUnlocked(root,owner,expectedRevision,next){
  const head=await optionalJson(root,HEAD);
  if(!head)invalid("placement_not_initialized");
  const current=await readPlacement(root,owner);
  if(current.revision!==expectedRevision)invalid("placement_revision_conflict");
  const proposed=checked(next,owner);
  if(proposed.revision!==expectedRevision+1)invalid("placement_revision_conflict");
  if(head.format==="snapshot"||typeof root.createExclusiveFile==="function"){
    const file=await root.getFileHandle(HEAD),writer=await file.createWritable();
    try{
      // Capture the provider version before rechecking the revision. A writer
      // on another device cannot overwrite the committed head with stale data.
      const latest=await readPlacement(root,owner);
      if(latest.revision!==expectedRevision||snapshotDigest(latest)!==snapshotDigest(current))invalid("placement_revision_conflict");
      await writer.write(JSON.stringify({format:"snapshot",index:proposed}));
      await writer.close();
    }catch(e){try{await writer.abort()}catch{}throw e}
    const committed=await readPlacement(root,owner);
    if(snapshotDigest(committed)!==snapshotDigest(proposed))invalid("placement_commit_conflict");
    return proposed;
  }
  const target=1-head.slot;
  await writeStorageFile(root,SLOT(target),JSON.stringify(proposed));
  const verified=checked(await optionalJson(root,SLOT(target)),owner);
  if(verified.revision!==proposed.revision || JSON.stringify(verified)!==JSON.stringify(proposed))
    invalid("placement_write_verification_failed");
  // The head is the commit point. Callers must serialize writes using
  // the existing structural lock; this function alone is not a CAS.
  await writeStorageFile(root,HEAD,JSON.stringify({schema:1,owner,slot:target,revision:proposed.revision,digest:snapshotDigest(proposed)}));
  // Confirm the commit point still resolves to our exact generation.
  // Another client can race outside the local Web Lock; never report success
  // if its head overwrote ours during the commit.
  const committed=await readPlacement(root,owner);
  if(committed.revision!==proposed.revision || snapshotDigest(committed)!==snapshotDigest(proposed))
    invalid("placement_commit_conflict");
  return proposed;
}
async function movePlacementUnlocked(root,owner,ids,destinationId,expectedRevisions={},verify,afterCommit){
  const current=await readPlacement(root,owner);
  if(!current)invalid("placement_not_initialized");
  const next=planLogicalMove(current,ids,destinationId,expectedRevisions);
  if(verify)await verify(current);
  const committed=await commitPlacementUnlocked(root,owner,current.revision,next);
  await afterCommit?.(committed);return committed;
}

// All writes are serialized with existing repository structure operations,
// including other tabs where Web Locks are supported. No nested lock calls.
export const initializePlacement=(root,owner,index,verify)=>structuralLock(()=>initializePlacementUnlocked(root,owner,index,verify));
export const commitPlacement=(root,owner,expectedRevision,next)=>structuralLock(()=>commitPlacementUnlocked(root,owner,expectedRevision,next));
// The caller must already hold the structural write lock.
export const commitPlacementLocked=commitPlacementUnlocked;
export const movePlacement=(root,owner,ids,destinationId,expectedRevisions={},verify,afterCommit)=>structuralLock(()=>movePlacementUnlocked(root,owner,ids,destinationId,expectedRevisions,verify,afterCommit));
