import {validNode,validOperation,revision,uuid,MAX_BATCH,MAX_BYTES,size} from "./contract.js";
const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
const done=t=>new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onabort=()=>reject(t.error||Error("transaction_aborted"));t.onerror=()=>reject(t.error)});
export async function openProStorage({factory=globalThis.indexedDB,owner,workspace,id=()=>crypto.randomUUID()}){
 if(typeof owner!=="string"||!owner||!uuid(workspace))throw Error("invalid_scope");
 const open=factory.open("cluster-note-pro:"+JSON.stringify([owner,workspace]),1);
 open.onupgradeneeded=()=>{
  const d=open.result;
  d.createObjectStore("nodes",{keyPath:"id"});
  const out=d.createObjectStore("outbox",{keyPath:"seq",autoIncrement:true});
  out.createIndex("node","node.id");out.createIndex("operation","operationId",{unique:true});
  d.createObjectStore("conflicts",{keyPath:"operationId"});
 };
 const db=await req(open);
 db.onversionchange=()=>db.close();
 async function tx(stores,mode,fn){
  const t=db.transaction(stores,mode),completion=done(t);
  // Observe the rejection even if an individual request fails first.
  completion.catch(()=>{});
  try{const result=await fn(t);await completion;return result}catch(e){try{t.abort()}catch{}await completion.catch(()=>{});throw e}
 }
 const read=key=>tx(["nodes"],"readonly",t=>req(t.objectStore("nodes").get(key)));
 async function commit(node,{expectedRevision,type}){
  if(!validNode(node)||!revision(expectedRevision))throw Error("invalid_node");
  return tx(["nodes","outbox"],"readwrite",async t=>{
   const nodes=t.objectStore("nodes"),out=t.objectStore("outbox"),old=await req(nodes.get(node.id));
   if((old?.revision??0)!==expectedRevision||(old?.deleted&&type!=="DELETE"))throw Error("local_revision_conflict");
   if(old?.conflict)throw Error("unresolved_conflict");
   const operation={operationId:id(),baseRevision:expectedRevision,node:structuredClone(node),type};
   if(!validOperation(operation))throw Error("invalid_operation");
   const next={...operation.node,revision:expectedRevision+1,pending:true};
   await req(out.add(operation));await req(nodes.put(next));return next;
  });
 }
 async function batch(){
  return tx(["outbox"],"readonly",async t=>{
   const rows=await req(t.objectStore("outbox").getAll(null,MAX_BATCH)),out=[];
   for(const row of rows){if(size([...out,row])>MAX_BYTES)break;out.push(row)}
   return out;
  });
 }
 async function mergeRemote(node){
  if(!validNode(node)||!revision(node.revision)||node.revision===0)throw Error("invalid_remote_node");
  return tx(["nodes"],"readwrite",async t=>{
   const s=t.objectStore("nodes"),old=await req(s.get(node.id));
   // An incoming fetch can never erase unsent local work or roll back a revision.
   if(old?.pending||old?.conflict||(old&&old.revision>=node.revision))return old;
   const value={...node,pending:false};await req(s.put(value));return value;
  });
 }
 async function settle(operation,result){
  if(result.operationId!==operation.operationId)throw Error("receipt_mismatch");
  return tx(["nodes","outbox","conflicts"],"readwrite",async t=>{
   const out=t.objectStore("outbox"),nodes=t.objectStore("nodes"),row=await req(out.get(operation.seq));
   if(!row)return;
   if(row.operationId!==operation.operationId)throw Error("receipt_mismatch");
   const current=await req(nodes.get(row.node.id));
   if(result.status==="ack"){
    if(result.revision!==row.baseRevision+1)throw Error("receipt_revision_mismatch");
    await req(out.delete(row.seq));
    const pending=await req(out.index("node").count(row.node.id));
    if(current)await req(nodes.put({...current,pending:pending>0}));
   }else if(result.status==="conflict"){
    await req(t.objectStore("conflicts").put({operationId:row.operationId,operation:row,remoteRevision:result.revision,reason:result.reason}));
    if(current)await req(nodes.put({...current,conflict:true,pending:true}));
   }else throw Error("invalid_receipt");
  });
 }
 return Object.freeze({read,commit,batch,mergeRemote,settle,close:()=>db.close()});
}
