import {CORE} from "./linkcore.js?v=0148";
import {config} from "./aci.js?v=0148";
import {isAttachment,attachmentFiles} from "./study-model.js?v=0148";
import {workspaceDirectory} from "./repositories.js?v=0148";
import {markDirty,readIndex} from "./workspace-index.js?v=0148";
import {writeStorageFile} from "./storage-json.js?v=0148";
import {messageRoles} from "./message-role.js?v=0148";

function check(ok){if(!ok)throw Error("invalid_target")}
function page(items,{limit=config.page,cursor=0}){
 check(Number.isInteger(limit)&&limit>0&&limit<=config.page&&Number.isInteger(cursor)&&cursor>=0);
 return {items:items.slice(cursor,cursor+limit),next:cursor+limit<items.length?cursor+limit:null};
}
export async function mapCommand({store,root,owner,current,valid,append,invalidate},name,a){
 const graph=store.graph,rootId=graph.nodes[0].id;
 const byId=new Map(graph.nodes.map(n=>[n.id,n]));
 const get=id=>{const n=byId.get(id);check(n&&store.rows.has(id));return n};
 const chat=id=>{const n=get(id);check(!isAttachment(n));return n};
 const describe=n=>{const {files,...summary}=n;return {...summary,name:store.rows.get(n.id).name,kind:isAttachment(n)?"attachment":"chat",...(isAttachment(n)?{fileCount:attachmentFiles(n).length}:{})}};
 check(valid());
 if(name==="map_info")return {rootId,version:graph.version,revision:graph.revision,count:graph.nodes.length};
 if(name==="map_list_nodes"){
  if(a.parent_id)get(a.parent_id);
  const p=page(graph.nodes.filter(n=>!a.parent_id||n.parent===a.parent_id),a);
  const ids=new Set(p.items.map(n=>n.id));
  return {...p,items:p.items.map(describe),links:graph.links.filter(([id])=>ids.has(id)).slice(0,config.page)};
 }
 if(name==="map_get_node"){const n=get(a.node_id),summary=describe(n);if(!isAttachment(n))return summary;const p=page(attachmentFiles(n),a);return {...summary,files:p.items.map(({blobId,...file})=>file),nextFileCursor:p.next}}
 if(name==="map_create_node"||name==="map_copy_node"||name==="map_create_attachment"){
  get(a.parent_id);if(name==="map_copy_node")chat(a.source_id);
  if(name==="map_create_attachment"){
   check(a.filename.length<=255&&!/[\\/\x00-\x1f]/.test(a.filename));
   const bytes=Uint8Array.from(atob(a.content),s=>s.charCodeAt(0));
   await store.addAttachment(new File([bytes],a.filename,{type:"application/octet-stream"}),a.parent_id);
  }else await store.add({name:a.name},a.parent_id);
  return {...describe(store.graph.nodes.at(-1)),revision:store.graph.revision};
 }
 if(name==="map_link_nodes"||name==="map_move_node"){
  const next=structuredClone(graph);
  if(name==="map_move_node"){
   get(a.node_id);check(Number.isSafeInteger(a.x)&&Number.isSafeInteger(a.y));
   Object.assign(next.nodes.find(n=>n.id===a.node_id),{x:a.x,y:a.y});
  }else{
   const x=get(a.source_id).id,y=get(a.target_id).id;check(x!==y&&["add","remove"].includes(a.action));
   next.links=next.links.filter(pair=>!(pair.includes(x)&&pair.includes(y)));
   if(a.action==="add")next.links.push([x,y]);
  }
  await store.commit(next);return {revision:store.graph.revision};
 }
 const n=get(a.node_id);
 if(name==="map_delete_node"){
  check(n.id!==rootId&&n.id!==current);
  await store.remove(n.id);invalidate();return {deleted:n.id};
 }
 if(name==="map_rename_node"){
  const row=store.rows.get(n.id);
  await store.rename(n.id,{name:a.name,description:row.description,icon:row.icon,keepAvatar:row.hasAvatar});
  return describe(store.graph.nodes.find(x=>x.id===n.id));
 }
 if(name==="map_read_attachment"){
  check(isAttachment(n));
  const file=await store.readAttachment(n.id,a.file_id),offset=a.offset??0,count=Math.min(a.limit??4096,4096);
  check(offset>=0&&offset<=file.size&&count>0);
  const chunk=new Uint8Array(await file.slice(offset,offset+count).arrayBuffer());
  return {content:btoa(String.fromCharCode(...chunk)),size:file.size,offset};
 }
 chat(n.id);
 const C=CORE.workspace,base=await workspaceDirectory(n.id===rootId?root:store.scope,owner,n.id);
 check(valid());
 if(name==="map_send_message"){
  const r={schema:C.schema,id:crypto.randomUUID(),kind:C.kinds.text,role:messageRoles.agent,createdAt:new Date().toISOString(),pinned:false,text:a.content};
  if(n.id===current)await append(r);
  else{
   const dir=await base.getDirectoryHandle(C.entries,{create:true});
   await markDirty(base);check(valid());await writeStorageFile(dir,r.id+".json",JSON.stringify(r));invalidate();
  }
  return {id:r.id,createdAt:r.createdAt};
 }
 check(name==="map_list_messages");
 let entries;
 try{entries=await base.getDirectoryHandle(C.entries)}catch(e){if(e.name==="NotFoundError")return page([],a);throw e}
 const index=await readIndex(base,entries,()=>{},()=>!valid(),{forceScan:true,readOnly:true});
 check(!index.failed&&valid());
 return page(index.rows.filter(r=>r.kind===C.kinds.text).reverse().map(({id,role,createdAt,text})=>({id,role,createdAt,text:text.slice(0,200)})),a);
}
