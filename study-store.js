import {bindRoot} from "./storage.js?v=0135";
import {registerStorageRoot,registeredStorageDescriptor,storageIdentity} from "./storage-provider.js?v=0135";
import {readJsonFile,writeStorageFile} from "./storage-json.js?v=0135";
import {workspaceDirectory,readChildSnapshot,listRepositories,createRepository,deleteRepositories,updateRepository,repositoryStorageIdentity} from "./repositories.js?v=0135";
import {applyDirectoryChange} from "./table-directory-index.js?v=0135";
import {limits as C,reconcile,withoutNode,isAttachment,attachmentRows,nodePosition} from "./study-model.js?v=0135";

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
 if(data.version!==C.version||data.repo!==repo||!Array.isArray(data.nodes)||!Array.isArray(data.links))throw Error("repoInvalid");
 return data;
}
// Each live chat manifest is authoritative. The separate graph only stores
// presentation and links. Missing positions recover as children of the root.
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
 async function commit(next,mutate){
  const run=async()=>{
   check();
   const current=await metadata(await workspaceDirectory(root,owner,row.id),row.id);
   if((current.revision||0)!==graph.revision)throw Error("studyConflict");
   check();
   const rollback=await mutate?.();
   try{
    check();
    next.revision=graph.revision+1;
    await writeStorageFile(dir,C.file,JSON.stringify({...next,repo:row.id}));
    graph=next;
   }catch(e){await rollback?.();throw e}
  };
  return navigator.locks?navigator.locks.request(key,run):run();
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
 async function addAttachment(file,parent,onProgress){
  check();if(!(file instanceof Blob)||!file.name)throw Error("repoInvalid");
  const next=structuredClone(graph);
  const id="att_"+crypto.randomUUID(),node={id,parent,kind:"attachment",name:file.name,size:file.size,mime:file.type||"application/octet-stream",...nodePosition(next.nodes,parent,true)};
  await commit(next,async()=>{
   const folder=await dir.getDirectoryHandle(C.attachments,{create:true});onProgress?.(1);
   try{await writeStorageFile(folder,id,file);onProgress?.(2);next.nodes.push(node);rows.set(id,node)}
   catch(e){try{await folder.removeEntry(id)}catch{}throw e}
   return async()=>{rows.delete(id);await folder.removeEntry(id)};
  });
 }
 async function readAttachment(id){
  check();const n=graph.nodes.find(n=>n.id===id);
  if(!isAttachment(n))throw Error("repoInvalid");
  const folder=await dir.getDirectoryHandle(C.attachments);
  const f=await (await folder.getFileHandle(id)).getFile();check();
  if(f.size!==n.size)throw Error("repoInvalid");
  return new File([f],n.name,{type:n.mime,lastModified:f.lastModified});
 }
 async function remove(id,onProgress){
  if(id===row.id)throw Error("repoInvalid");
  const next=withoutNode(graph,id),target=graph.nodes.find(n=>n.id===id);
  if(isAttachment(target)){
   const before={...graph};await commit(next);onProgress?.(1);
   try{check();const folder=await dir.getDirectoryHandle(C.attachments);await folder.removeEntry(id);rows.delete(id);onProgress?.(2)}
   catch(e){await commit(before);throw e}
   return;
  }
  // Publish the reversible change first. Failed deletion restores the graph.
  const before={...graph};
  await commit(next);onProgress?.(1);
  try{
   check();
   const result=await deleteRepositories(scope,owner,[id]);
   if(!result.deleted.includes(id))throw Error("failed");
   rows.delete(id);onProgress?.(2);
  }catch(e){await commit(before);throw e}
  await patchDirectory(row.id,"delete",[id]);
 }
 async function rename(id,input){
  check();
  const target=graph.nodes.find(n=>n.id===id);
  if(isAttachment(target)){
   const name=String(input.name||"").trim();
   if(!name||name.length>255||name.includes("/")||name.includes(String.fromCharCode(92))||[...name].some(c=>c.charCodeAt(0)<32))throw Error("repoInvalid");
   const next=structuredClone(graph),n=next.nodes.find(n=>n.id===id);n.name=name;
   await commit(next);rows.set(id,n);return;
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
 return {key,scope,rows,refresh,provisional:Array.isArray(cachedChildren),get graph(){return graph},commit,add,remove,rename,addAttachment,readAttachment};
}
