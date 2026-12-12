import {bindRoot} from "./storage.js?v=0132";
import {registerStorageRoot,registeredStorageDescriptor} from "./storage-provider.js?v=0132";
import {readJsonFile,writeStorageFile} from "./storage-json.js?v=0132";
import {workspaceDirectory,childRepositoryScope,listRepositories,createRepository,deleteRepositories,updateRepository,repositoryStorageIdentity} from "./repositories.js?v=0132";
import {limits as C,reconcile} from "./study-model.js?v=0132";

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
export async function studyStore(root,owner,row,active){
 const dir=await workspaceDirectory(root,owner,row.id);
 const scope=await childRepositoryScope(root,owner,row.id);
 const key=JSON.stringify([repositoryStorageIdentity(root,owner),row.id]);
 const [data,children]=await Promise.all([metadata(dir,row.id),listRepositories(scope,owner,false,{readOnly:true})]);
 const rows=new Map([row,...children].map(r=>[r.id,r]));
 let graph=reconcile([...rows.values()],data);
 const check=()=>{if(!active())throw Error("mismatch")};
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
 async function add(name,parent){
  const next=structuredClone(graph);
  const p=next.nodes.find(n=>n.id===parent);
  let x=p.x,y=p.y+C.gapY;
  const taken=new Set(next.nodes.filter(n=>Math.abs(n.y-y)<C.height).map(n=>Math.round(n.x/C.gapX)));
  while(taken.has(Math.round(x/C.gapX)))x+=C.gapX;
  await commit(next,async()=>{
   const chat=await createRepository(scope,owner,{name});
   rows.set(chat.id,chat);
   next.nodes.push({id:chat.id,parent,x,y});
   return async()=>{await deleteRepositories(scope,owner,[chat.id]);rows.delete(chat.id)};
  });
 }
 async function remove(id){
  if(id===row.id)throw Error("repoInvalid");
  const next=structuredClone(graph),parent=next.nodes.find(n=>n.id===id).parent;
  next.nodes=next.nodes.filter(n=>n.id!==id);
  for(const n of next.nodes)if(n.parent===id)n.parent=parent;
  next.links=next.links.filter(pair=>!pair.includes(id));
  // Publish the reversible change first. Failed deletion restores the graph.
  const before=structuredClone(graph);
  await commit(next);
  try{
   check();
   const result=await deleteRepositories(scope,owner,[id]);
   if(!result.deleted.includes(id))throw Error("failed");
   rows.delete(id);
  }catch(e){await commit(before);throw e}
 }
 async function rename(id,name){
  check();
  const changed=await updateRepository(id===row.id?root:scope,owner,id,{...rows.get(id),name,keepAvatar:true,avatar:null});
  rows.set(id,changed);
 }
 async function refresh(valid){
  const [data,children]=await Promise.all([metadata(dir,row.id),listRepositories(scope,owner,false,{readOnly:true})]);
  if(!valid())return false;
  if((data.revision||0)===graph.revision&&rows.size===children.length+1&&
   children.every(r=>rows.get(r.id)?.name===r.name&&rows.get(r.id)?.updatedAt===r.updatedAt))return false;
  const latest=[rows.get(row.id),...children];
  const next=reconcile(latest,data);
  rows.clear();for(const item of latest)rows.set(item.id,item);
  graph=next;
  return true;
 }
 return {key,scope,rows,refresh,get graph(){return graph},commit,add,remove,rename};
}
