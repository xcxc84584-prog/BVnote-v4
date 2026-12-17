import {bindRoot} from "./storage.js?v=0157";
import {registerStorageRoot,registeredStorageDescriptor,storageIdentity} from "./storage-provider.js?v=0157";
import {readJsonFile,writeStorageFile} from "./storage-json.js?v=0157";
import {workspaceDirectory,readChildSnapshot,createRepository,deleteRepositories,updateRepository,repositoryStorageIdentity,loadRepositoryAvatar} from "./repositories.js?v=0157";
import {editableTextName} from "./text-piece-document.js?v=0157";
import {applyDirectoryChange} from "./table-directory-index.js?v=0157";
import {limits as C,reconcile,withoutNode,isAttachment,attachmentRows,attachmentFiles,attachmentBlobId,nodePosition} from "./study-model.js?v=0157";

export async function studyRoot(base,owner){
 const descriptor=registeredStorageDescriptor(base);
 if(!descriptor||descriptor.owner!==owner)throw Error("mismatch");
 const root=await base.getDirectoryHandle(C.folder,{create:true});
 await bindRoot(root,owner,true,{persist:false,study:true});
 registerStorageRoot(root,{...descriptor,rootId:JSON.stringify([C.folder,descriptor.rootId])});
 return root;
}
async function metadata(dir,repo){
 let file;
 try{file=await dir.getFileHandle(C.file)}catch(e){if(e.name==="NotFoundError")return {};throw e}
 const data=await readJsonFile(file);
 if(![C.version,C.previousVersion,C.legacyVersion].includes(data.version)||data.repo!==repo||!Array.isArray(data.nodes)||!Array.isArray(data.links))throw Error("repoInvalid");
 if(data.nodes.some(n=>n.kind==="attachment"&&!isAttachment(n)))throw Error("repoInvalid");
 const refs=data.nodes.filter(isAttachment).flatMap(attachmentFiles),ids=refs.map(f=>f.id),blobs=refs.map(attachmentBlobId);
 if(new Set(ids).size!==ids.length||new Set(blobs).size!==blobs.length||data.version!==C.version&&refs.some(f=>Object.hasOwn(f,"blobId")))throw Error("repoInvalid");
 return data;
}
// Each live chat manifest is authoritative. The separate graph only stores
// presentation and links. Missing positions recover as children of the root.
const localLocks=new Map();
async function serialized(key,run){if(globalThis.navigator?.locks)return navigator.locks.request(key,run);const prior=localLocks.get(key)||Promise.resolve();const work=prior.catch(()=>{}).then(run);localLocks.set(key,work);try{return await work}finally{if(localLocks.get(key)===work)localLocks.delete(key)}}
export async function studyStore(root,owner,row,active,progress=()=>{},cachedChildren=null){
 const {scope,dir,data,children,row:verifiedRow}=await readChildSnapshot(root,owner,row.id,dir=>{
  if(!active())throw Error("mismatch");
  progress(2);
  return metadata(dir,row.id);
 },cachedChildren);
 progress(3);
 const key=JSON.stringify([repositoryStorageIdentity(root,owner),row.id]);
 const rows=new Map([verifiedRow,...children,...attachmentRows(data)].map(r=>[r.id,r]));
 let graph=reconcile([...rows.values()],data);

 const check=()=>{if(!active())throw Error("mismatch")};
 // The unified table uses the existing JSON index; update its affected branch
 // when a MAP mutation commits on the separate physical storage root.
 const descriptor=registeredStorageDescriptor(root);let combinedIdentity=null;
 try{const [kind,baseId]=JSON.parse(descriptor.rootId);if(kind===C.folder)combinedIdentity=storageIdentity({...descriptor,rootId:JSON.stringify(["combined",baseId])})}catch{}
 const patchDirectory=(path,kind,value)=>combinedIdentity?applyDirectoryChange(combinedIdentity,path,kind,value):Promise.resolve();
 async function commit(next,mutate,after){
  const expected=next.revision;
  const run=async()=>{
   check();
   const current=await metadata(await workspaceDirectory(root,owner,row.id),row.id);
   if((current.revision||0)!==expected||graph.revision!==expected)throw Error("studyConflict");
   check();
   const rollback=await mutate?.();
   try{
    check();
    next.revision=expected+1;
    await writeStorageFile(dir,C.file,JSON.stringify({...next,repo:row.id}));
    graph=next;
   }catch(e){await rollback?.();throw e}
   return after?.();
  };
  return serialized(key,run);
 }
 async function add(input,parent,onProgress){
  const next=structuredClone(graph);
  const {x,y}=nodePosition(next.nodes,parent);
  let created;await commit(next,async()=>{
   const chat=created=await createRepository(scope,owner,input,onProgress);
   rows.set(chat.id,chat);
   next.nodes.push({id:chat.id,parent,x,y});
   return async()=>{await deleteRepositories(scope,owner,[chat.id]);rows.delete(chat.id)};
  });
  await patchDirectory(row.id,"create",created);
 }
 function validateFiles(files){
  if(!Array.isArray(files)||!files.length||files.length>C.attachmentFileMax||files.some(f=>!(f instanceof Blob)||!f.name||f.name.length>C.attachmentFilenameMax||/[\\/\x00-\x1f]/.test(f.name)))throw Error("repoInvalid");
 }
 function newRefs(files){return files.map(f=>({id:"att_"+crypto.randomUUID(),name:f.name,size:f.size,mime:f.type||"application/octet-stream"}))}
 function titleValue(name,max=C.attachmentTitleMax){const value=String(name||"").trim();if(!value||value.length>max||/[\\/\x00-\x1f]/.test(value))throw Error("repoInvalid");return value}
 async function ledger(){try{const data=await readJsonFile(await dir.getFileHandle(C.attachmentCleanupFile));if(!Array.isArray(data.ids)||data.ids.some(id=>typeof id!=="string"||!/^att_[0-9a-f-]{36}$/.test(id)))throw Error("repoInvalid");return new Set(data.ids)}catch(e){if(e.name==="NotFoundError")return new Set();throw e}}
 async function setLedger(ids){if(ids.size)await writeStorageFile(dir,C.attachmentCleanupFile,JSON.stringify({ids:[...ids]}));else try{await dir.removeEntry(C.attachmentCleanupFile)}catch(e){if(e.name!=="NotFoundError")throw e}}
 async function markCleanup(refs){const ids=await ledger();for(const ref of refs)ids.add(attachmentBlobId(ref));await setLedger(ids)}
 async function recoverCleanup(current){check();const ids=await ledger();if(!ids.size)return 0;const referenced=new Set(current.nodes.filter(isAttachment).flatMap(n=>attachmentFiles(n).map(attachmentBlobId)));let folder;try{folder=await dir.getDirectoryHandle(C.attachments)}catch(e){if(e.name!=="NotFoundError")return ids.size}for(const id of [...ids]){if(referenced.has(id)){ids.delete(id);continue}try{check();if(folder)await folder.removeEntry(id);ids.delete(id)}catch(e){if(e.name==="NotFoundError")ids.delete(id)}}check();await setLedger(ids);return ids.size}
 async function recoverPersisted(){const current=await metadata(dir,row.id);return recoverCleanup({nodes:current.nodes||[]})}
 async function retryCleanup(){return serialized(key,async()=>{check();return recoverPersisted()})}
 async function writeRefs(files,refs,onProgress){
  await markCleanup(refs);const folder=await dir.getDirectoryHandle(C.attachments,{create:true});
  const rollback=async()=>{try{await recoverPersisted()}catch{}};
  onProgress?.(1);
  try{for(let i=0;i<files.length;i++){check();await writeStorageFile(folder,attachmentBlobId(refs[i]),files[i])}onProgress?.(2);return rollback}
  catch(e){await rollback();throw e}
 }
 async function addAttachment(file,parent,onProgress,title){
  check();const legacy=!Array.isArray(file),files=legacy?[file]:file;validateFiles(files);
  const name=titleValue(legacy?file.name:title,legacy?255:C.attachmentTitleMax),next=structuredClone(graph),id="att_"+crypto.randomUUID(),refs=newRefs(files);
  if(legacy)refs[0].id=id;
  const node={id,parent,kind:"attachment",name,size:refs.reduce((n,f)=>n+f.size,0),mime:refs.length===1?refs[0].mime:"application/octet-stream",...(!legacy?{files:refs}:{}),...nodePosition(next.nodes,parent,true)};
  await commit(next,async()=>{const rollback=await writeRefs(files,refs,onProgress);next.nodes.push(node);return rollback},async()=>{rows.set(id,node);try{await recoverPersisted()}catch{}});
 }
 async function appendAttachments(id,files){
  check();validateFiles(files);const next=structuredClone(graph),n=next.nodes.find(x=>x.id===id),old=attachmentFiles(n);
  if(old.length+files.length>C.attachmentFileMax)throw Error("studyAttachmentLimit");
  const refs=newRefs(files);n.files=[...old,...refs];n.size=n.files.reduce((sum,f)=>sum+f.size,0);n.mime=n.files.length===1?n.files[0].mime:"application/octet-stream";
  await commit(next,()=>writeRefs(files,refs),async()=>{rows.set(id,n);try{await recoverPersisted()}catch{}});return n;
 }
 async function removeAttachments(id,fileIds,onProgress=()=>{}){
  check();const next=structuredClone(graph),n=next.nodes.find(x=>x.id===id),refs=attachmentFiles(n);
  if(!Array.isArray(fileIds)||!fileIds.length||new Set(fileIds).size!==fileIds.length||fileIds.some(id=>!refs.some(f=>f.id===id)))throw Error("repoInvalid");
  const selected=new Set(fileIds),removed=refs.filter(f=>selected.has(f.id)),remaining=refs.filter(f=>!selected.has(f.id));
  if(!remaining.length)throw Error("studyKeepFile");
  n.files=remaining;n.size=remaining.reduce((sum,f)=>sum+f.size,0);n.mime=remaining.length===1?remaining[0].mime:"application/octet-stream";
  const report=(stage,done,total)=>{try{onProgress({stage,done,total})}catch{}};
  report("storageVerifying");
  return commit(next,async()=>{await markCleanup(removed);report("operationIndex")},async()=>{rows.set(id,n);report("operationCleanup");let cleanupFailed=removed.length;try{cleanupFailed=await recoverPersisted()}catch{}report("operationCleanup",Math.max(0,removed.length-cleanupFailed),removed.length);return {node:n,cleanupFailed,removedCount:removed.length,bytes:removed.reduce((sum,f)=>sum+f.size,0)}});
 }
 function updateFileNode(n,refs){n.files=refs;n.size=refs.reduce((sum,f)=>sum+f.size,0);n.mime=refs.length===1?refs[0].mime:"application/octet-stream"}
 function extension(name){const dot=name.lastIndexOf(".");return dot>0?name.slice(dot).toLowerCase():""}
 async function renameAttachmentFile(id,fileId,value){
  check();const next=structuredClone(graph),n=next.nodes.find(x=>x.id===id),refs=attachmentFiles(n),ref=refs.find(f=>f.id===fileId);
  if(!ref)throw Error("attachment_file_required");const name=titleValue(value,C.attachmentFilenameMax);
  if(extension(name)!==extension(ref.name))throw Error("studyFileExtensionHint");
  updateFileNode(n,refs.map(f=>f.id===fileId?{...f,name}:f));await commit(next,undefined,()=>{rows.set(id,n)});return n;
 }
 async function replaceAttachmentFile(id,fileId,output,source,expected){
  check();const next=structuredClone(graph),n=next.nodes.find(x=>x.id===id),refs=attachmentFiles(n),ref=refs.find(f=>f.id===fileId);
  if(!ref||!expected||!editableTextName(ref.name)||!(output instanceof Blob)||!source||ref.name!==expected.name||ref.size!==expected.size||attachmentBlobId(ref)!==attachmentBlobId(expected))throw Error("file_changed");
  const replacement={...ref,size:output.size,blobId:"att_"+crypto.randomUUID()};
  updateFileNode(n,refs.map(f=>f.id===fileId?replacement:f));
  return commit(next,async()=>{
   const folder=await dir.getDirectoryHandle(C.attachments),current=await (await folder.getFileHandle(attachmentBlobId(ref))).getFile();
   if(current.size!==source.size||current.lastModified!==source.lastModified)throw Error("file_changed");
   await markCleanup([ref]);return writeRefs([output],[replacement]);
  },async()=>{rows.set(id,n);let cleanupFailed=1;try{cleanupFailed=await recoverPersisted()}catch{}return {node:n,cleanupFailed}});
 }
 async function readAttachment(id,fileId){
  check();const n=graph.nodes.find(n=>n.id===id),refs=attachmentFiles(n);
  const ref=fileId?refs.find(f=>f.id===fileId):refs.length===1?refs[0]:null;
  if(!ref)throw Error("attachment_file_required");
  const folder=await dir.getDirectoryHandle(C.attachments);
  const f=await (await folder.getFileHandle(attachmentBlobId(ref))).getFile();check();
  if(f.size!==ref.size)throw Error("repoInvalid");
  return new File([f],ref.name,{type:ref.mime,lastModified:f.lastModified});
 }
 async function remove(id,onProgress){
  if(id===row.id)throw Error("repoInvalid");
  const next=withoutNode(graph,id),target=graph.nodes.find(n=>n.id===id);
  if(isAttachment(target)){
   const refs=attachmentFiles(target);return commit(next,async()=>{await markCleanup(refs)},async()=>{rows.delete(id);onProgress?.(1);let cleanupFailed=refs.length;try{cleanupFailed=await recoverPersisted()}catch{}onProgress?.(2);return {cleanupFailed}});
  }
  // Delete the physical repository first. Never publish a graph that hides a
  // still-present repository: a tab crash at that point would orphan user data.
  check();
  const result=await deleteRepositories(scope,owner,[id]);
  if(!result.deleted.includes(id))throw Error("failed");
  onProgress?.(1);
  // Once physical deletion is verified, never roll it back by restoring a
  // stale graph. A failed graph write is repaired by refresh/reconciliation.
  rows.delete(id);
  try{await commit(next)}catch(e){
   try{await refresh(()=>true)}catch{}
   throw e;
  }
  onProgress?.(2);
  await patchDirectory(row.id,"delete",[id]);
 }
 async function rename(id,input){
  check();
  const target=graph.nodes.find(n=>n.id===id);
  if(isAttachment(target)){
   const name=titleValue(input.name,target.files?C.attachmentTitleMax:255);
   const next=structuredClone(graph),n=next.nodes.find(n=>n.id===id);n.files=attachmentFiles(n);n.name=name;
   await commit(next,undefined,()=>{rows.set(id,n)});return;
  }
  const changed=await updateRepository(id===row.id?root:scope,owner,id,input);
  rows.set(id,changed);
  await patchDirectory(id===row.id?"":row.id,"update",changed);
 }
 async function refresh(valid){
  const {data,children,row:latestRoot,dir:latestDir}=await readChildSnapshot(root,owner,row.id,d=>metadata(d,row.id));
  if(dir.isSameEntry&&!await dir.isSameEntry(latestDir))throw Error("mismatch");
  if(!valid())return false;
  const attachments=attachmentRows(data);
  if((data.revision||0)===graph.revision&&rows.size===children.length+attachments.length+1&&
   [latestRoot,...children].every(r=>rows.get(r.id)?.name===r.name&&rows.get(r.id)?.updatedAt===r.updatedAt))return false;
  const latest=[latestRoot,...children,...attachments];
  const next=reconcile(latest,data);
  rows.clear();for(const item of latest)rows.set(item.id,item);
  graph=next;
  return true;
 }
 // Import is an additive transaction of the currently open Map, not a new repository.
 async function exportArchive({valid=active,progress=()=>{}}={}){
  const {exportMapZip}=await import("./study-map-zip.js?v=0157");
  return serialized(key,async()=>{
   const snapshot=structuredClone(graph),isValid=()=>active()&&valid();
   const initial=await metadata(await workspaceDirectory(root,owner,row.id),row.id);
   if(!isValid()||(initial.revision||0)!==snapshot.revision)throw Error("studyConflict");
   const fresh=await readChildSnapshot(root,owner,row.id,d=>metadata(d,row.id));
   const sourceRows=new Map([fresh.row,...fresh.children,...attachmentRows(fresh.data)].map(r=>[r.id,r]));
   if(sourceRows.size!==snapshot.nodes.length||snapshot.nodes.some(n=>!sourceRows.has(n.id)))throw Error("studyConflict");
   const archive=await exportMapZip(snapshot,{rows:sourceRows,openChat:id=>workspaceDirectory(id===row.id?root:scope,owner,id),readAvatar:id=>loadRepositoryAvatar(id===row.id?root:scope,owner,id),readAttachment,valid:isValid,progress});
   const after=await readChildSnapshot(root,owner,row.id,d=>metadata(d,row.id));
   if(!isValid()||(after.data.revision||0)!==snapshot.revision||JSON.stringify([after.row,...after.children].map(r=>[r.id,r.updatedAt]))!==JSON.stringify([fresh.row,...fresh.children].map(r=>[r.id,r.updatedAt])))throw Error("studyConflict");
   return archive;
  });
 }
 async function importArchive(blob,{valid=active,progress=()=>{}}={}){
  const {readMapZip,subtreePlacement,writeImportedChat}=await import("./study-map-zip.js?v=0157");
  const isValid=()=>active()&&valid(),assertValid=()=>{if(!isValid())throw Error("archive_cancelled")};
  const archive=await readMapZip(blob,{valid:isValid});assertValid();
  const next=structuredClone(graph),positions=subtreePlacement(next,archive),created=[],refs=[],ids=new Map(),addedRows=[];
  const rollback=async()=>{
   let failed=false;
   if(created.length){try{const result=await deleteRepositories(scope,owner,created.map(r=>r.id));if(result.deleted.length!==created.length)failed=true}catch{failed=true}}
   if(refs.length){try{const folder=await dir.getDirectoryHandle(C.attachments);for(const ref of refs){try{await folder.removeEntry(attachmentBlobId(ref))}catch(e){if(e.name!=="NotFoundError")failed=true}}}catch(e){if(e.name!=="NotFoundError")failed=true}}
   if(failed)throw Error("map_archive_cleanup");
  };
  await commit(next,async()=>{
   try{
    let done=0;
    for(const n of archive.nodes){
     assertValid();
     if(n.type==="attachment"){
      const id="att_"+crypto.randomUUID(),files=n.files.map(f=>({id:"att_"+crypto.randomUUID(),name:f.name,size:f.size,mime:f.mime}));
      refs.push(...files);await markCleanup(files);
      const folder=await dir.getDirectoryHandle(C.attachments,{create:true});
      for(let i=0;i<files.length;i++){assertValid();await writeStorageFile(folder,files[i].id,n.files[i].file)}
      const item={id,kind:"attachment",name:n.name,size:files.reduce((sum,f)=>sum+f.size,0),mime:files.length===1?files[0].mime:"application/octet-stream",files};
      ids.set(n.id,id);addedRows.push(item);
     }else{
      // The source root is a regular Chat in this Map, with a fresh ID and local owner.
      const item=await createRepository(scope,owner,{name:n.name,description:n.description,icon:n.icon,avatar:n.avatar});
      created.push(item);ids.set(n.id,item.id);addedRows.push(item);
      await writeImportedChat(await workspaceDirectory(scope,owner,item.id),n.messages,isValid);
     }
     progress(++done,archive.nodes.length);
    }
    assertValid();
    const added=new Map(addedRows.map(r=>[r.id,r]));
    for(const n of archive.nodes){
     const id=ids.get(n.id),item=added.get(id);
     next.nodes.push({id,parent:n.id===archive.root?row.id:ids.get(n.parent),...positions.get(n.id),...(n.type==="attachment"?item:{})});
    }
    next.links.push(...archive.links.map(([a,b])=>[ids.get(a),ids.get(b)]));
    return rollback;
   }catch(e){await rollback();throw e}
  },async()=>{for(const item of addedRows)rows.set(item.id,item);try{await recoverPersisted()}catch{}});
  // The graph is committed; directory indexes are derived caches.
  for(const item of created)try{await patchDirectory(row.id,"create",item)}catch{}
  return {id:ids.get(archive.root),count:archive.nodes.length};
 }
 let cleanupFailed=0;try{cleanupFailed=await retryCleanup()}catch{cleanupFailed=1}
 return {key,scope,rows,refresh,retryCleanup,cleanupFailed,provisional:Array.isArray(cachedChildren),get graph(){return graph},commit,add,remove,rename,addAttachment,appendAttachments,removeAttachments,renameAttachmentFile,replaceAttachmentFile,readAttachment,exportArchive,importArchive};
}
