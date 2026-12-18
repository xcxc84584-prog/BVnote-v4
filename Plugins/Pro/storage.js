import {validFile} from "./file-contract.js";
import {validNode,validOperation,revision,uuid,MAX_BATCH,MAX_BYTES,size} from "./contract.js";
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
const done=t=>new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onabort=()=>reject(t.error||Error("transaction_aborted"));t.onerror=()=>reject(t.error)});
export async function openProStorage({factory=globalThis.indexedDB,owner,workspace,id=()=>crypto.randomUUID()}){
 if(typeof owner!=="string"||!owner||!uuid(workspace))throw Error("invalid_scope");
 const open=factory.open("cluster-note-pro:"+JSON.stringify([owner,workspace]),6);
 open.onupgradeneeded=()=>{
  const d=open.result;
  if(!d.objectStoreNames.contains("nodes")){
   d.createObjectStore("nodes",{keyPath:"id"});
   const out=d.createObjectStore("outbox",{keyPath:"seq",autoIncrement:true});
   out.createIndex("node","node.id");out.createIndex("operation","operationId",{unique:true});
   d.createObjectStore("conflicts",{keyPath:"operationId"});
  }
  // Boolean and null are not valid IndexedDB index keys. Use a string key for root and UUID scopes.
  const nodes=open.transaction.objectStore("nodes");
  if(!nodes.indexNames.contains("parentKey"))nodes.createIndex("parentKey","parentKey");
  if(!nodes.indexNames.contains("entryName"))nodes.createIndex("entryName",["parentKey","name"]);
  if(!d.objectStoreNames.contains("pages"))d.createObjectStore("pages",{keyPath:"key"});
  if(!d.objectStoreNames.contains("files"))d.createObjectStore("files",{keyPath:["id","revision"]});
  if(!d.objectStoreNames.contains("pslogs")){const logs=d.createObjectStore("pslogs",{keyPath:"id"});logs.createIndex("status","status")}
  if(!d.objectStoreNames.contains("downloads")){const downloads=d.createObjectStore("downloads",{keyPath:["id","revision","part"]});downloads.createIndex("file",["id","revision"])}
 };
 const db=await req(open);
 db.onversionchange=()=>db.close();
 async function tx(stores,mode,fn){
  const t=db.transaction(stores,mode),completion=done(t);
  // Observe the rejection even if an individual request fails first.
  completion.catch(()=>{});
  try{const result=await fn(t);await completion;return result}catch(e){try{t.abort()}catch{}await completion.catch(()=>{});throw e}
 }
 const parentKey=parent=>parent??"root";
 const localChildren=parent=>tx(["nodes"],"readonly",t=>req(t.objectStore("nodes").index("parentKey").getAll(parentKey(parent))));
 const findLocal=(parent,name)=>tx(["nodes"],"readonly",async t=>(await req(t.objectStore("nodes").index("entryName").getAll([parentKey(parent),name]))).find(n=>!n.deleted));
 const read=key=>tx(["nodes"],"readonly",t=>req(t.objectStore("nodes").get(key)));
 async function commit(node,{expectedRevision,type,blob,scope}){
  if(!validNode(node)||!revision(expectedRevision))throw Error("invalid_node");
  const file=node.metadata?.file;
  if(blob!==undefined&&(!(blob instanceof Blob)||!validFile(file)||file.bytes!==blob.size||file.revision!==expectedRevision+1))throw Error("invalid_file");
  return tx(["nodes","outbox","files"],"readwrite",async t=>{
   const nodes=t.objectStore("nodes"),out=t.objectStore("outbox"),old=await req(nodes.get(node.id));
   if((old?.revision??0)!==expectedRevision||(old?.deleted&&type!=="DELETE"))throw Error("local_revision_conflict");
   if(old?.conflict)throw Error("unresolved_conflict");
   if(scope!==undefined){
    if(!uuid(scope)||type!=="UPDATE"||!old||old.parent!==node.parent||old.name!==node.name||old.deleted||node.deleted)throw Error("scope_denied");
    let current=old;const visited=new Set();
    while(current?.id!==scope){if(!current||current.deleted||!current.parent||visited.has(current.id)||visited.size>=64)throw Error("scope_denied");visited.add(current.id);current=await req(nodes.get(current.parent))}
    if(current.deleted||current.metadata?.fsType!=="directory")throw Error("scope_denied");
   }
   if(node.metadata?.fsType&&!node.deleted){
    const matches=await req(nodes.index("entryName").getAll([parentKey(node.parent),node.name]));
    if(matches.some(x=>x.id!==node.id&&!x.deleted&&x.metadata?.fsType))throw Error("entry_exists");
   }
   const operation={operationId:id(),baseRevision:expectedRevision,node:structuredClone({id:node.id,parent:node.parent,name:node.name,kind:node.kind,metadata:node.metadata,deleted:node.deleted}),type};
   if(!validOperation(operation))throw Error("invalid_operation");
   const next={...operation.node,revision:expectedRevision+1,parentKey:parentKey(node.parent),localOverlay:true,pending:true};
   if(blob!==undefined)await req(t.objectStore("files").put({id:node.id,revision:file.revision,blob}));
   await req(out.add(operation));await req(nodes.put(next));return next;
  });
 }
 async function batch(){
  return tx(["outbox"],"readonly",async t=>{
   const rows=await req(t.objectStore("outbox").getAll(null,MAX_BATCH)),out=[];
   for(const row of rows){if(size([...out,row])>MAX_BYTES-2048)break;out.push(row)}
   return out;
  });
 }
 async function forgetEntry(parent,name,id){return tx(["nodes"],"readwrite",async t=>{const s=t.objectStore("nodes"),old=await req(s.get(id));if(old&&!old.pending&&!old.conflict&&old.parent===parent&&old.name===name)await req(s.delete(id))})}
 async function mergeRemote(node){
  if(!validNode(node)||!revision(node.revision)||node.revision===0)throw Error("invalid_remote_node");
  return tx(["nodes"],"readwrite",async t=>{
   const s=t.objectStore("nodes"),old=await req(s.get(node.id));
   // An incoming fetch can never erase unsent local work or roll back a revision.
   if(old?.pending||old?.conflict||(old&&old.revision>=node.revision))return old;
   const value={...node,parentKey:parentKey(node.parent),pending:false};await req(s.put(value));return value;
  });
 }
 async function cachePage(parent,cursor,result){
  if(!Array.isArray(result.nodes)||result.nodes.some(n=>!validNode(n)||!revision(n.revision)||n.revision===0||n.parent!==parent||n.deleted)||!(result.cursor===null||uuid(result.cursor)))throw Error("invalid_page");
  return tx(["nodes","pages"],"readwrite",async t=>{
   const nodes=t.objectStore("nodes");
   for(const node of result.nodes){
    const old=await req(nodes.get(node.id));
    if(!old?.pending&&!old?.conflict&&(!old||old.revision<=node.revision))await req(nodes.put({...node,parentKey:parentKey(parent),pending:false}));
   }
   await req(t.objectStore("pages").put({key:JSON.stringify([parent,cursor]),ids:result.nodes.map(n=>n.id),cursor:result.cursor}));
  });
 }
 async function cachedPage(parent,cursor){
  return tx(["nodes","pages"],"readonly",async t=>{
   const page=await req(t.objectStore("pages").get(JSON.stringify([parent,cursor]))),nodes=t.objectStore("nodes");
   if(!page)return null;
   const values=[];
   for(const id of page.ids){const n=await req(nodes.get(id));if(n&&!n.deleted&&n.parent===parent&&(!cursor||!(n.pending||n.localOverlay)))values.push(n)}
   if(!cursor){
    const local=await req(nodes.index("parentKey").getAll(parentKey(parent)));
    const seen=new Set(values.map(n=>n.id));
    for(const n of local)if((n.pending||n.localOverlay)&&!n.deleted&&!seen.has(n.id))values.push(n);
   }
   return {nodes:values,cursor:page.cursor};
  });
 }
 async function fileRead(id,revision){return tx(["files"],"readonly",async t=>(await req(t.objectStore("files").get([id,revision])))?.blob)}
 async function fileCache(id,revision,blob){return tx(["files","downloads"],"readwrite",async t=>{
  await req(t.objectStore("files").put({id,revision,blob}));
  const d=t.objectStore("downloads");for(const key of await req(d.index("file").getAllKeys([id,revision])))await req(d.delete(key));
 })}
 async function downloadRead(id,revision,part){return tx(["downloads"],"readonly",t=>req(t.objectStore("downloads").get([id,revision,part])))}
 async function downloadWrite(id,revision,part,blob,hash){return tx(["downloads"],"readwrite",t=>req(t.objectStore("downloads").put({id,revision,part,blob,hash})))}
 async function downloadClear(id,revision){return tx(["downloads"],"readwrite",async t=>{const d=t.objectStore("downloads");for(const key of await req(d.index("file").getAllKeys([id,revision])))await req(d.delete(key))})}

 async function queuePS(rows){return tx(["pslogs"],"readwrite",async t=>{const s=t.objectStore("pslogs");let count=0;for(const row of rows){if(!await req(s.get(row.id))){await req(s.add({id:row.id,row,status:"pending"}));count++}}return count})}
 async function batchPS(){return tx(["pslogs"],"readonly",async t=>{const rows=await req(t.objectStore("pslogs").index("status").getAll("pending",8));const result=[];for(const {row} of rows){if(size([...result,row])>MAX_BYTES-2048)break;result.push(row)}return result})}
 async function ackPS(ids){return tx(["pslogs"],"readwrite",async t=>{const s=t.objectStore("pslogs");for(const id of ids){const row=await req(s.get(id));if(row)await req(s.put({...row,status:"ack"}))}})}
 async function settle(operation,result){
  if(result.operationId!==operation.operationId)throw Error("receipt_mismatch");
  return tx(["nodes","outbox","conflicts","files"],"readwrite",async t=>{
   const out=t.objectStore("outbox"),nodes=t.objectStore("nodes"),row=await req(out.get(operation.seq));
   if(!row)return;
   if(row.operationId!==operation.operationId)throw Error("receipt_mismatch");
   const current=await req(nodes.get(row.node.id));
   if(result.status==="ack"){
    if(result.revision!==row.baseRevision+1)throw Error("receipt_revision_mismatch");
    await req(out.delete(row.seq));
    const pending=await req(out.index("node").count(row.node.id));
    if(current)await req(nodes.put({...current,pending:pending>0}));
    // Acknowledged old file versions can be removed once no queued operation references them.
    const previous=row.node.metadata?.file;
    if(previous&&previous.revision!==current?.metadata?.file?.revision){
     const remaining=await req(out.index("node").getAll(row.node.id));
     if(!remaining.some(x=>x.node.metadata?.file?.revision===previous.revision))await req(t.objectStore("files").delete([row.node.id,previous.revision]));
    }
   }else if(result.status==="conflict"){
    await req(t.objectStore("conflicts").put({operationId:row.operationId,operation:row,remoteRevision:result.revision,reason:result.reason}));
    if(current)await req(nodes.put({...current,conflict:true,pending:true}));
   }else throw Error("invalid_receipt");
  });
 }
 return Object.freeze({read,findLocal,forgetEntry,localChildren,commit,batch,mergeRemote,cachePage,cachedPage,fileRead,fileCache,downloadRead,downloadWrite,downloadClear,queuePS,batchPS,ackPS,settle,close:()=>db.close()});
}
