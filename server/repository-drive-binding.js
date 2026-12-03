import {CORE} from "../linkcore.js";
const C=CORE.storageProvider.cloud,D=CORE.agentStorage;
export const isRepositoryScope=scope=>scope===C.bindingScope;
const fields="id,name,parents,trashed,mimeType,capabilities(canAddChildren)";
const quote=v=>String(v).replace(/\\/g,"\\\\").replace(/'/g,"\\'");
async function findFolder(drive,parent,name){
 const q=new URLSearchParams({q:"'"+quote(parent)+"' in parents and trashed = false and mimeType = '"+D.folderMime+"' and name = '"+quote(name)+"'",fields:"nextPageToken,files("+fields+")",pageSize:String(CORE.agentAPI.maxList)});
 const found=[];
 do{const data=await drive("/files?"+q);found.push(...(data.files||[]));if(found.length>1)throw Error(CORE.storageProvider.errors.conflict);if(!data.nextPageToken)break;q.set("pageToken",data.nextPageToken)}while(true);
 return found[0]||null;
}
function checked(folder,name){
 if(!folder?.id||folder.name!==name||folder.trashed||folder.mimeType!==D.folderMime||!folder.capabilities?.canAddChildren)throw Error("missing");
 return folder;
}
async function resolveFolder(drive,parent,name,create){
 let folder=await findFolder(drive,parent,name);
 if(!folder&&create){
  folder=await drive("/files?fields="+encodeURIComponent(fields),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,mimeType:D.folderMime,parents:[parent]})});
  // Recheck uniqueness after creation. Concurrent external changes are not transactional.
  const confirmed=await findFolder(drive,parent,name);
  if(confirmed&&confirmed.id!==folder.id)throw Error(CORE.storageProvider.errors.conflict);
  // Drive list indexing can lag behind a successful create. Validate returned metadata directly.
  if(confirmed)folder=confirmed;
 }
 return checked(folder,name);
}
export async function resolveRepositoryFolder(drive,{create=false,expectedId=null,boundParent=null}={}){
 if(boundParent){const parent=checked(boundParent,boundParent.name);const existing=await findFolder(drive,parent.id,C.directory);if(existing&&(!expectedId||existing.id===expectedId))return checked(existing,C.directory);if(!expectedId){if(existing)throw Error(CORE.storageProvider.errors.conflict);return resolveFolder(drive,parent.id,C.directory,create)}}
 const parent=await resolveFolder(drive,"root",C.rootName,create&&!expectedId);
 const folder=await resolveFolder(drive,parent.id,C.directory,create&&!expectedId);
 if(expectedId&&folder.id!==expectedId)throw Error("missing");
 return folder;
}
