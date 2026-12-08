import {CORE} from "./linkcore.js?v=0120";
import {rebaseUpdates,sameValue} from "./sync-conflicts.js?v=0120";
import {compactCommit} from "./commit-compactor.js?v=0120";
import {storageIdentity} from "./storage-provider.js?v=0120";
import {isMessageRole} from "./message-role.js?v=0120";
const C=CORE.storageProvider.localCommit,S=C.stores;
export const localEntityKinds=Object.freeze(["repositories","messages","attachments","orders"]);
const invalid=message=>new DOMException(message,"InvalidStateError");
const nonempty=v=>typeof v==="string"&&v.length>0;
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const textRow=(v,id)=>!!v&&v.id===id&&v.schema===CORE.workspace.schema&&v.kind===CORE.workspace.kinds.text&&typeof v.text==="string"&&typeof v.pinned==="boolean"&&typeof v.createdAt==="string"&&Number.isFinite(Date.parse(v.createdAt))&&Object.keys(v).every(k=>["id","schema","kind","text","pinned","createdAt","role"].includes(k))&&(v.role===undefined||isMessageRole(v.role))&&new TextEncoder().encode(JSON.stringify(v)).length<=CORE.agentAPI.maxFileBytes;
const repoPath=v=>typeof v==="string"&&v.split("/").length<=CORE.agentAPI.maxDepth&&v.split("/").every(x=>x.startsWith("repo_")&&uuid(x.slice(5)));
export function localScope(descriptor){if(descriptor?.provider!==CORE.storageProvider.providers.cloud)throw invalid("cloud_descriptor_required");return storageIdentity(descriptor)}
export function createLocalStore({factory=globalThis.indexedDB,name=C.db}={}){
 let opening=null;
 function open(){if(!factory)return Promise.reject(invalid("indexeddb_unavailable"));if(opening)return opening;
  opening=new Promise((resolve,reject)=>{const request=factory.open(name,C.schema);let blocked=false;
   request.onupgradeneeded=()=>{const db=request.result;for(const kind of localEntityKinds){if(!db.objectStoreNames.contains(S[kind])){const store=db.createObjectStore(S[kind],{keyPath:["scope","container","id"]});store.createIndex("byContainer",["scope","container"])}}
    if(!db.objectStoreNames.contains(S.outbox)){const store=db.createObjectStore(S.outbox,{keyPath:["scope","operationId"]});store.createIndex("bySequence",["scope","sequence"],{unique:true})}
    const outbox=request.transaction.objectStore(S.outbox);if(!outbox.indexNames.contains("byEntity"))outbox.createIndex("byEntity",["scope","kind","container","id"]);
    if(!db.objectStoreNames.contains(S.checkpoints))db.createObjectStore(S.checkpoints,{keyPath:["scope","stream"]});
    if(!db.objectStoreNames.contains(S.conflicts))db.createObjectStore(S.conflicts,{keyPath:["scope","kind","container","id"]});
    if(!db.objectStoreNames.contains(S.sequences))db.createObjectStore(S.sequences,{keyPath:"scope"});
    if(!db.objectStoreNames.contains(S.batches))db.createObjectStore(S.batches,{keyPath:"scope"});
    if(!db.objectStoreNames.contains(S.status))db.createObjectStore(S.status,{keyPath:"scope"});
    if(!db.objectStoreNames.contains(S.transfers))db.createObjectStore(S.transfers,{keyPath:["scope","operationId"]});
    if(!db.objectStoreNames.contains(S.receipts))db.createObjectStore(S.receipts,{keyPath:["scope","operationId"]})};
   request.onblocked=()=>{blocked=true;reject(invalid("local_db_blocked"))};request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result;if(blocked){db.close();return}db.onversionchange=()=>{db.close();opening=null};resolve(db)}
  }).catch(e=>{opening=null;throw e});return opening
 }
 async function transact(names,mode,work){const db=await open();return new Promise((resolve,reject)=>{let tx,value,failure;try{tx=mode==="readwrite"?db.transaction(names,mode,{durability:"strict"}):db.transaction(names,mode)}catch(e){reject(e);return}
   const abort=e=>{failure??=e;try{tx.abort()}catch{}};
   tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(failure||tx.error||invalid("local_transaction_aborted"));tx.onerror=()=>{};
   const run=fn=>{try{fn()}catch(e){abort(e)}};
   const request=(req,next)=>{req.onsuccess=()=>run(()=>next(req.result));req.onerror=()=>{failure??=req.error}};
   run(()=>work({store:n=>tx.objectStore(n),request,finish:v=>{value=v},abort}));
  })}
 function key(scope,kind,container,id){if(!localEntityKinds.includes(kind)||typeof container!=="string"||!nonempty(id))throw invalid("invalid_local_entity");return [scope,container,id]}
 async function get(descriptor,kind,container,id){const scope=localScope(descriptor),k=key(scope,kind,container,id);return transact([S[kind]],"readonly",({store,request,finish})=>request(store(S[kind]).get(k),finish))}
 async function list(descriptor,kind,container,{includeDeleted=false}={}){const scope=localScope(descriptor);key(scope,kind,container,"_");return transact([S[kind]],"readonly",({store,request,finish})=>request(store(S[kind]).index("byContainer").getAll([scope,container]),rows=>finish(includeDeleted?rows:rows.filter(r=>!r.deleted))))}
 // Cursor iteration uses one request; never await network or timers inside a write transaction.
 async function readPending(descriptor,{limit=C.maxOperations}={}){const scope=localScope(descriptor);if(!Number.isInteger(limit)||limit<1||limit>C.maxOperations)throw invalid("invalid_local_limit");return transact([S.outbox],"readonly",({store,request,finish})=>{const rows=[],req=store(S.outbox).index("bySequence").openCursor(IDBKeyRange.bound([scope,0],[scope,Number.MAX_SAFE_INTEGER]));request(req,cursor=>{if(!cursor||rows.length>=limit){finish(rows);return}rows.push(cursor.value);cursor.continue()})})}
 async function pendingStreams(descriptor){const scope=localScope(descriptor);return transact([S.outbox],"readonly",({store,request,finish})=>{const found=new Map(),req=store(S.outbox).index("bySequence").openCursor(IDBKeyRange.bound([scope,0],[scope,Number.MAX_SAFE_INTEGER]));request(req,c=>{if(!c){finish([...found.values()]);return}const {kind,container}=c.value;found.set(JSON.stringify([kind,container]),{kind,container});c.continue()})})}
 async function seed(descriptor,kind,container,entries){const scope=localScope(descriptor);if(!Array.isArray(entries)||entries.length>C.maxOperations)throw invalid("invalid_local_seed");for(const e of entries){key(scope,kind,container,e.id);if(!Object.hasOwn(e,"value"))throw invalid("invalid_local_seed")}
  return transact([S[kind]],"readwrite",({store,request,finish})=>{const table=store(S[kind]);let i=0,written=0;function next(){if(i===entries.length){finish(written);return}const e=entries[i++];request(table.get([scope,container,e.id]),prior=>{if(prior?.pending){next();return}request(table.put({scope,container,id:e.id,value:e.value,baseValue:e.value,baseDeleted:false,baseVersion:e.baseVersion??null,localRevision:(prior?.localRevision??0)+1,pending:false,deleted:false}),()=>{written++;next()})})}next()})}
 async function commit(descriptor,operations){const scope=localScope(descriptor);
  if(!Array.isArray(operations)||!operations.length||operations.length>C.maxOperations)throw invalid("invalid_local_operations");
  const ids=new Set();for(const op of operations){key(scope,op.kind,op.container,op.id);if(!["create","update","delete"].includes(op.action)||!nonempty(op.operationId)||ids.has(op.operationId)||op.action!=="delete"&&!Object.hasOwn(op,"value"))throw invalid("invalid_local_operation");if(op.dependencies!==undefined&&(!Array.isArray(op.dependencies)||op.dependencies.some(x=>!nonempty(x)||x===op.operationId)))throw invalid("invalid_local_dependencies");ids.add(op.operationId)}
  const names=[...new Set(operations.map(o=>S[o.kind])),S.outbox,S.sequences,S.receipts];
  return transact(names,"readwrite",({store,request,finish,abort})=>{const outbox=store(S.outbox),sequences=store(S.sequences),results=[];let i=0,sequence=0;
   request(sequences.get(scope),counter=>{sequence=counter?.sequence??0;next()});
   function next(){if(i===operations.length){request(sequences.put({scope,sequence}),()=>finish(results));return}
    const op=operations[i++],table=store(S[op.kind]),k=[scope,op.container,op.id];
    request(store(S.receipts).get([scope,op.operationId]),receipt=>{if(receipt){abort(invalid("duplicate_operation_id"));return}request(outbox.get([scope,op.operationId]),duplicate=>{if(duplicate){abort(invalid("duplicate_operation_id"));return}
     request(table.get(k),prior=>{
      if(op.action==="create"?!!prior:!prior||prior.deleted){abort(invalid("local_entity_conflict"));return}
      if(op.expectedRevision!==undefined&&op.expectedRevision!==(prior?.localRevision??0)){abort(invalid("local_revision_conflict"));return}
      if(sequence>=Number.MAX_SAFE_INTEGER){abort(invalid("local_sequence_exhausted"));return}
      const baseVersion=prior?prior.baseVersion:op.baseVersion??null,localRevision=(prior?.localRevision??0)+1;
      const row={scope,container:op.container,id:op.id,value:op.action==="delete"?null:op.value,...(prior&&Object.hasOwn(prior,"baseValue")?{baseValue:prior.baseValue,baseDeleted:prior.baseDeleted}:!prior?{baseValue:null,baseDeleted:true}:{}),baseVersion,remoteFileId:prior?.remoteFileId??null,localRevision,pending:true,deleted:op.action==="delete"};
      const entry={scope,operationId:op.operationId,sequence:++sequence,kind:op.kind,container:op.container,id:op.id,action:op.action,baseVersion,localRevision,payload:row.value,dependencies:[...new Set([...(op.dependencies||[]),...(prior?.lastOperationId?[prior.lastOperationId]:[])])],status:"pending",createdAt:op.createdAt};
      row.lastOperationId=op.operationId;request(table.put(row),()=>request(outbox.add(entry),()=>{results.push({row,operation:entry});next()}))
     })
    })})
   }
  })}
 // Freeze the oldest causal prefix and its source mapping atomically; subsequent edits append new operations.
 async function freezeBatch(descriptor,{batchId,createdAt,limit=C.maxOperations}={}){
  const scope=localScope(descriptor);
  if(!nonempty(batchId)||!nonempty(createdAt)||!Number.isInteger(limit)||limit<1||limit>C.maxOperations)throw invalid("invalid_commit_batch");
  return transact([S.batches,S.outbox,S.receipts,S.conflicts],"readwrite",({store,request,finish,abort})=>{
   const batches=store(S.batches),outbox=store(S.outbox);
   request(batches.get(scope),existing=>{
    if(existing){const remaining=existing.commands.filter(c=>!(existing.acknowledged||[]).includes(c.operationId));let i=0;function check(){if(i===remaining.length){finish(existing);return}const c=remaining[i++];request(store(S.conflicts).get([scope,c.kind,c.container,c.id]),conflict=>{if(conflict){abort(invalid("unresolved_sync_conflict"));return}check()})}check();return}
    const rows=[],req=outbox.index("bySequence").openCursor(IDBKeyRange.bound([scope,0],[scope,Number.MAX_SAFE_INTEGER]));
    request(req,cursor=>{
     if(cursor&&rows.length<limit){rows.push(cursor.value);cursor.continue();return}
     if(!rows.length){finish(null);return}
     const own=new Set(rows.map(r=>r.operationId)),external=[...new Set(rows.flatMap(r=>r.dependencies).filter(id=>!own.has(id)))],confirmed=new Map();let dep=0;
     function resolveDependency(){if(dep<external.length){const id=external[dep++];request(store(S.receipts).get([scope,id]),receipt=>{if(!receipt){abort(invalid("unresolved_commit_dependency"));return}confirmed.set(id,receipt.wireOperationId);resolveDependency()});return}
      let plan;try{plan=compactCommit(rows,{acknowledged:[...confirmed.keys()]});for(const cmd of plan.commands)cmd.dependencies=[...new Set(cmd.dependencies.map(id=>confirmed.get(id)||id))]}catch(e){abort(e);return}
      const batch={scope,batchId,createdAt,status:"frozen",firstSequence:rows[0].sequence,lastSequence:rows.at(-1).sequence,acknowledged:[],...plan};
      let i=0;function mark(){if(i===rows.length){request(batches.add(batch),()=>finish(batch));return}const row=rows[i++];request(outbox.put({...row,status:"frozen",batchId}),mark)}mark();
     }let ci=0;function checkConflict(){if(ci===rows.length){resolveDependency();return}const r=rows[ci++];request(store(S.conflicts).get([scope,r.kind,r.container,r.id]),conflict=>{if(conflict){abort(invalid("unresolved_sync_conflict"));return}checkConflict()})}checkConflict();
    });
   })
  })
 }
 async function activeBatch(descriptor){const scope=localScope(descriptor);return transact([S.batches],"readonly",({store,request,finish})=>request(store(S.batches).get(scope),finish))}
 // ACKs are applied only against the current immutable batch and committed with entity/outbox changes.
 async function acknowledge(descriptor,batchId,acks){const scope=localScope(descriptor);
  if(!nonempty(batchId)||!Array.isArray(acks)||!acks.length||acks.length>C.maxOperations||new Set(acks.map(a=>a?.operationId)).size!==acks.length)throw invalid("invalid_commit_ack");
  return transact([S.batches,S.outbox,S.receipts,S.transfers,S.status,...localEntityKinds.map(k=>S[k])],"readwrite",({store,request,finish,abort})=>{
   const batches=store(S.batches),outbox=store(S.outbox),receipts=store(S.receipts);
   request(batches.get(scope),batch=>{
    if(!batch||batch.batchId!==batchId){abort(invalid("stale_commit_ack"));return}
    const done=new Set(batch.acknowledged||[]),byId=new Map(batch.commands.map(c=>[c.operationId,c]));
    for(const a of acks){const cmd=byId.get(a?.operationId);if(!cmd||a.status!=="ack"||(cmd.action!=="delete"&&!nonempty(a.version))||(cmd.action==="delete"&&a.version!==null)){abort(invalid("invalid_commit_ack"));return}}
    let i=0;
    function next(){if(i===acks.length){const complete=done.size===batch.commands.length,result={complete,acknowledged:done.size};request(complete?batches.delete(scope):batches.put({...batch,acknowledged:[...done]}),()=>request(store(S.status).put({scope,lastAckAt:Date.now()}),()=>finish(result)));return}
     const a=acks[i++],cmd=byId.get(a.operationId);if(done.has(a.operationId)){next();return}
     // A later command must not be confirmed before the previous causal prefix.
     const expected=batch.commands.find(c=>!done.has(c.operationId));if(expected!==cmd){abort(invalid("out_of_order_commit_ack"));return}
     let j=0;function removeSource(){if(j<cmd.sourceOperationIds.length){const id=cmd.sourceOperationIds[j++];request(outbox.get([scope,id]),row=>{if(!row||row.batchId!==batchId||row.status!=="frozen"){abort(invalid("missing_frozen_operation"));return}request(receipts.add({scope,operationId:id,wireOperationId:cmd.operationId,batchId,version:a.version}),()=>request(outbox.delete([scope,id]),removeSource))});return}
      const table=store(S[cmd.kind]);request(table.get([scope,cmd.container,cmd.id]),row=>{if(!row){abort(invalid("missing_local_entity"));return}const latest=cmd.sourceOperationIds.includes(row.lastOperationId);const updated={...row,baseVersion:a.version,baseValue:cmd.payload,baseDeleted:cmd.action==="delete",pending:!latest};if(latest)delete updated.lastOperationId;
       request(table.put(updated),()=>request(outbox.index("byEntity").getAll([scope,cmd.kind,cmd.container,cmd.id]),later=>{const pending=later.filter(x=>x.status==="pending");let pi=0;function adjust(){if(pi===pending.length){done.add(a.operationId);request(store(S.transfers).delete([scope,a.operationId]),next);return}const p=pending[pi++];request(outbox.put({...p,baseVersion:a.version}),adjust)}adjust()}))})
     }removeSource()
    }next()
   })
  })
 }
 // Mutate only an isolated, never-frozen text CREATE. All checks and writes share the outbox transaction.
 async function rewriteUnsentText(descriptor,container,id,{action,expected,value,destination}={}){
  const scope=localScope(descriptor),kind="messages",k=key(scope,kind,container,id),ck=[scope,kind,container,id];
  if(!repoPath(container)||!uuid(id)||!["update","delete","move"].includes(action)||!textRow(expected,id)||action==="update"&&(!textRow(value,id)||value.createdAt!==expected.createdAt||value.role!==expected.role)||action==="move"&&(!repoPath(destination)||destination===container))throw invalid("invalid_local_rewrite");
  return transact([S.messages,S.repositories,S.outbox,S.conflicts,S.batches],"readwrite",({store,request,finish,abort})=>{
   const table=store(S.messages),outbox=store(S.outbox),conflicts=store(S.conflicts);
   const reject=()=>abort(invalid("local_rewrite_blocked"));
   request(table.get(k),row=>request(conflicts.get(ck),conflict=>request(outbox.index("byEntity").getAll(ck),ops=>{
    if(conflict||!row?.pending||row.deleted||!row.baseDeleted||row.baseVersion!==null||!sameValue(row.value,expected)||ops.length!==1){reject();return}
    const op=ops[0];if(op.status!=="pending"||op.action!=="create"||op.baseVersion!==null||op.dependencies.length||op.operationId!==row.lastOperationId||!sameValue(op.payload,row.value)){reject();return}
    request(store(S.batches).get(scope),batch=>{if(batch?.commands.some(c=>c.sourceOperationIds.includes(op.operationId))){reject();return}
     // External dependency check includes the entire scope, not merely the first batch.
     const cursor=outbox.index("bySequence").openCursor(IDBKeyRange.bound([scope,0],[scope,Number.MAX_SAFE_INTEGER]));
     request(cursor,c=>{if(c){if(c.value.operationId!==op.operationId&&c.value.dependencies.includes(op.operationId)){reject();return}c.continue();return}apply()});
    });
    function apply(){
     if(action==="delete"){request(outbox.delete([scope,op.operationId]),()=>request(table.delete(k),()=>finish(null)));return}
     const target=action==="move"?destination:container,next={...row,container:target,value:action==="update"?value:row.value,localRevision:row.localRevision+1};
     function write(){request(outbox.put({...op,container:target,payload:next.value,localRevision:next.localRevision}),()=>request(table.put(next),()=>{if(action==="move")request(table.delete(k),()=>finish(next));else finish(next)}))}
     if(action!=="move"){write();return}
     const parts=target.split("/"),repoId=parts.pop(),parent=parts.join("/");
     request(store(S.repositories).get([scope,parent,repoId]),dest=>{if(!dest||dest.deleted||dest.pending||!dest.baseVersion||!nonempty(dest.remoteFileId)||dest.value?.schema!==CORE.repositories.schema||dest.value?.id!==repoId||dest.value?.owner!==descriptor.owner){reject();return}request(table.get([scope,target,id]),existing=>request(conflicts.get([scope,kind,target,id]),other=>{if(existing||other){reject();return}write()}))})
    }
   })))
  })
 }
 // Resolve only unsent text conflicts with no frozen or external dependent operations.
 // Keep-local makes a new CREATE; neither option overwrites or deletes remote files.
 async function resolveTextConflict(descriptor,expected,{choice,copyId,operationId,createdAt}={}){
  const scope=localScope(descriptor),kind="messages",container=expected?.container,id=expected?.id,k=key(scope,kind,container,id),ck=[scope,kind,container,id];
  if(!repoPath(container)||!uuid(id)||expected.kind!==kind||!["remote","copy"].includes(choice)||choice==="copy"&&(!uuid(copyId)||!uuid(operationId)||copyId===id||typeof createdAt!=="string"||!Number.isFinite(Date.parse(createdAt))))throw invalid("invalid_conflict_resolution");
  return transact([S.messages,S.outbox,S.conflicts,S.batches,S.sequences,S.receipts],"readwrite",({store,request,finish,abort})=>{
   const table=store(S.messages),outbox=store(S.outbox),conflicts=store(S.conflicts),reject=()=>abort(invalid("conflict_resolution_blocked"));
   request(conflicts.get(ck),conflict=>request(table.get(k),row=>request(outbox.index("byEntity").getAll(ck),ops=>{
    if(!conflict||!sameValue(conflict,expected)||!row?.pending||row.localRevision!==conflict.localRevision||!textRow(row.value,id)||!sameValue(row.value,conflict.local)||!ops.length||ops.length>C.maxOperations||ops.some(o=>o.status!=="pending")||(conflict.remoteDeleted?conflict.remoteVersion!==null:(!textRow(conflict.remote,id)||!nonempty(conflict.remoteVersion)))){reject();return}
    const own=new Set(ops.map(o=>o.operationId));if(!own.has(row.lastOperationId)||ops.some(o=>o.dependencies.some(dep=>!own.has(dep)))){reject();return}
    request(store(S.batches).get(scope),batch=>{if(batch?.commands.some(c=>c.sourceOperationIds.some(x=>own.has(x)))){reject();return}
     const cursor=outbox.index("bySequence").openCursor(IDBKeyRange.bound([scope,0],[scope,Number.MAX_SAFE_INTEGER]));request(cursor,c=>{if(c){if(!own.has(c.value.operationId)&&c.value.dependencies.some(x=>own.has(x))){reject();return}c.continue();return}prepare()})
    });
    function prepare(){if(choice==="remote"){replace(null);return}const copy={...row.value,id:copyId,createdAt};if(!textRow(copy,copyId)){reject();return}
     request(table.get([scope,container,copyId]),existing=>request(conflicts.get([scope,kind,container,copyId]),other=>request(outbox.get([scope,operationId]),pending=>request(store(S.receipts).get([scope,operationId]),receipt=>{if(existing||other||pending||receipt){reject();return}request(store(S.sequences).get(scope),counter=>{const sequence=(counter?.sequence??0)+1;if(!Number.isSafeInteger(sequence)){reject();return}replace({copy,sequence})})}))))
    }
    function replace(newCopy){let i=0;function remove(){if(i<ops.length){request(outbox.delete([scope,ops[i++].operationId]),remove);return}
      const deleted=conflict.remoteDeleted,value=deleted?null:conflict.remote,remote={scope,container,id,value,baseValue:value,baseDeleted:deleted,baseVersion:conflict.remoteVersion,remoteFileId:deleted?null:conflict.remoteFileId??null,localRevision:row.localRevision+1,pending:false,deleted};
      request(table.put(remote),()=>request(conflicts.delete(ck),()=>{if(!newCopy){finish({choice,container,id});return}const {copy,sequence}=newCopy,newRow={scope,container,id:copyId,value:copy,baseValue:null,baseDeleted:true,baseVersion:null,remoteFileId:null,localRevision:1,pending:true,deleted:false,lastOperationId:operationId},entry={scope,operationId,sequence,kind,container,id:copyId,action:"create",baseVersion:null,localRevision:1,payload:copy,dependencies:[],status:"pending",createdAt};request(store(S.sequences).put({scope,sequence}),()=>request(table.add(newRow),()=>request(outbox.add(entry),()=>finish({choice,container,id,copyId}))))}))
     }remove()}
   })))
  })
 }
 async function checkpoint(descriptor,stream){const scope=localScope(descriptor);if(!nonempty(stream))throw invalid("invalid_sync_stream");return transact([S.checkpoints],"readonly",({store,request,finish})=>request(store(S.checkpoints).get([scope,stream]),finish))}
 async function conflicts(descriptor){const scope=localScope(descriptor);return transact([S.conflicts],"readonly",({store,request,finish})=>{const rows=[],req=store(S.conflicts).openCursor();request(req,c=>{if(!c){finish(rows);return}if(c.value.scope===scope)rows.push(c.value);c.continue()})})}
 // Remote snapshots are verified by the caller; absence is never inferred from a partial listing.
 async function beginRemoteScan(descriptor,stream,expectedRevision){const scope=localScope(descriptor);if(!nonempty(stream)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw invalid("invalid_sync_page");return transact([S.checkpoints],"readwrite",({store,request,finish,abort})=>{const table=store(S.checkpoints);request(table.get([scope,stream]),cp=>{if((cp?.revision??0)!==expectedRevision){abort(invalid("stale_sync_checkpoint"));return}request(table.put({scope,stream,cursor:cp?.cursor??null,revision:expectedRevision,scanning:true}),()=>finish(true))})})}
 async function applyRemote(descriptor,stream,expectedRevision,changes,{cursor,advance=false}={}){
  const scope=localScope(descriptor);if(!nonempty(stream)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||!Array.isArray(changes)||changes.length>C.maxOperations||advance&&!nonempty(cursor))throw invalid("invalid_sync_page");
  const keys=new Set();for(const r of changes){key(scope,r.kind,r.container,r.id);const k=JSON.stringify([r.kind,r.container,r.id]);if(keys.has(k)||typeof r.deleted!=="boolean"||(!r.deleted&&(!nonempty(r.version)||!Object.hasOwn(r,"value")))||(r.deleted&&r.version!==null))throw invalid("invalid_sync_snapshot");keys.add(k)}
  return transact([S.checkpoints,S.conflicts,S.outbox,...localEntityKinds.map(k=>S[k])],"readwrite",({store,request,finish,abort})=>{
   const checkpoints=store(S.checkpoints),conflicts=store(S.conflicts),outbox=store(S.outbox);let i=0,merged=0,blocked=0;
   request(checkpoints.get([scope,stream]),cp=>{if((cp?.revision??0)!==expectedRevision){abort(invalid("stale_sync_checkpoint"));return}next()});
   function next(){if(i===changes.length){const result={merged,blocked,revision:expectedRevision+(advance?1:0)};if(advance)request(checkpoints.put({scope,stream,cursor,revision:result.revision}),()=>finish(result));else finish(result);return}
    const remote=changes[i++],table=store(S[remote.kind]),k=[scope,remote.container,remote.id],ck=[scope,remote.kind,remote.container,remote.id];
    request(table.get(k),row=>request(conflicts.get(ck),priorConflict=>{
     const clean=()=>{const value=remote.deleted?null:remote.value;request(table.put({scope,container:remote.container,id:remote.id,value,baseValue:value,baseDeleted:remote.deleted,baseVersion:remote.version,remoteFileId:remote.deleted?null:remote.remoteFileId??null,localRevision:(row?.localRevision??0)+1,pending:false,deleted:remote.deleted}),()=>request(conflicts.delete(ck),()=>{merged++;next()}))};
     if(!row?.pending&&!priorConflict){if(row&&row.baseVersion===remote.version&&row.deleted===remote.deleted&&(remote.remoteFileId===undefined||row.remoteFileId===remote.remoteFileId)&&sameValue(row.value,remote.value)){next();return}clean();return}
     if(!priorConflict&&row.baseVersion===remote.version&&row.baseDeleted===remote.deleted&&(remote.remoteFileId===undefined||row.remoteFileId===remote.remoteFileId)&&sameValue(row.baseValue,remote.deleted?null:remote.value)){next();return}
     request(outbox.index("byEntity").getAll(ck),ops=>{
      ops.sort((a,b)=>a.sequence-b.sequence);
      // A matching frozen create is not itself an ACK. Leave it for receipt reconciliation.
      if(!priorConflict&&!remote.deleted&&row.baseDeleted&&ops.length&&ops.every(o=>o.status==="frozen")&&ops[0].action==="create"&&sameValue(row.value,remote.value)){next();return}
      const rebase=priorConflict?{ok:false,reason:priorConflict.reason}:rebaseUpdates(row,ops,remote);
      if(!rebase.ok){request(conflicts.put({scope,kind:remote.kind,container:remote.container,id:remote.id,reason:rebase.reason,base:row?.baseValue,local:row?.value,remote:remote.deleted?null:remote.value,remoteDeleted:remote.deleted,remoteVersion:remote.version,remoteFileId:remote.remoteFileId??null,localRevision:row?.localRevision,fields:rebase.fields||[]}),()=>{blocked++;next()});return}
      let j=0;function writeOps(){if(j<rebase.operations.length){request(outbox.put(rebase.operations[j++]),writeOps);return}request(table.put({...row,value:rebase.value,baseValue:remote.value,baseDeleted:false,baseVersion:remote.version,remoteFileId:remote.remoteFileId??null,localRevision:row.localRevision+1}),()=>{merged++;next()})}writeOps()
     })
    }))
   }
  })
 }
 async function streamSnapshot(descriptor,stream,kind,container){const scope=localScope(descriptor);key(scope,kind,container,"_");return transact([S.checkpoints,S[kind]],"readonly",({store,request,finish})=>request(store(S.checkpoints).get([scope,stream]),cp=>{if(!cp?.cursor||cp.scanning){finish(null);return}request(store(S[kind]).index("byContainer").getAll([scope,container]),rows=>finish(rows.filter(r=>!r.deleted).map(r=>r.value))) }))}
 async function transfer(descriptor,operationId){const scope=localScope(descriptor);return transact([S.transfers],"readonly",({store,request,finish})=>request(store(S.transfers).get([scope,operationId]),finish))}
 async function saveTransfer(descriptor,batchId,operationId,state){const scope=localScope(descriptor);return transact([S.transfers,S.batches],"readwrite",({store,request,finish,abort})=>request(store(S.batches).get(scope),batch=>{const cmd=batch?.commands.find(c=>c.operationId===operationId&&c.channel==="data");if(!cmd||batch.batchId!==batchId||(batch.acknowledged||[]).includes(operationId)){abort(invalid("stale_attachment_transfer"));return}request(store(S.transfers).put({...state,scope,batchId,operationId}),()=>finish(state))}))}
 async function summary(descriptor){const scope=localScope(descriptor);return transact([S.outbox,S.status,S.conflicts],"readonly",({store,request,finish})=>{
  const result={pendingCount:0,pendingBytes:0,conflictCount:0,lastAckAt:null},range=IDBKeyRange.bound([scope,0],[scope,Number.MAX_SAFE_INTEGER]);
  request(store(S.status).get(scope),r=>{result.lastAckAt=r?.lastAckAt??null;request(store(S.conflicts).count(IDBKeyRange.bound([scope],[scope,[]])),n=>{result.conflictCount=n;const req=store(S.outbox).index("bySequence").openCursor(range);request(req,c=>{if(!c){finish(result);return}const v=c.value.payload;result.pendingCount++;result.pendingBytes+=v instanceof Blob?v.size:new TextEncoder().encode(JSON.stringify(v??null)).length;c.continue()})})})
 })}
 // Evict only acknowledged file bytes, not pending data, metadata or receipt history.
 async function evictConfirmedAttachments(descriptor,container,{targetBytes}={}){
  const scope=localScope(descriptor);key(scope,"attachments",container,"_");if(!Number.isSafeInteger(targetBytes)||targetBytes<1)throw invalid("invalid_eviction_target");
  return transact([S.attachments,S.messages,S.outbox,S.conflicts],"readwrite",({store,request,finish})=>{
   const attachments=store(S.attachments),outbox=store(S.outbox),conflicts=store(S.conflicts);let bytes=0,count=0;const req=attachments.index("byContainer").openCursor(IDBKeyRange.only([scope,container]));
   request(req,cursor=>{if(!cursor||bytes>=targetBytes||count>=C.maxOperations){finish({bytes,count});return}const a=cursor.value;
    if(a.pending||a.deleted||!a.baseVersion||!(a.value instanceof Blob)||!a.value.size){cursor.continue();return}
    const entity=[scope,"attachments",container,a.id],message=[scope,"messages",container,a.id];
    request(store(S.messages).get([scope,container,a.id]),m=>{
     if(!m||m.pending||m.deleted||!m.baseVersion||m.value?.kind!==CORE.workspace.kinds.file||m.value.id!==a.id||m.value.size!==a.value.size){cursor.continue();return}
     request(conflicts.get(entity),ac=>request(conflicts.get(message),mc=>{if(ac||mc){cursor.continue();return}
      request(outbox.index("byEntity").count(entity),ap=>request(outbox.index("byEntity").count(message),mp=>{if(ap||mp){cursor.continue();return}
       const size=a.value.size;request(cursor.update({...a,value:null,baseValue:null,evicted:true}),()=>{bytes+=size;count++;cursor.continue()})
      }))
     }))
    })
   })
  })
 }
 async function close(){if(opening){const p=opening;opening=null;try{(await p).close()}catch{}}}
 return {open,close,get,list,seed,commit,pending:readPending,pendingStreams,freezeBatch,activeBatch,acknowledge,checkpoint,conflicts,beginRemoteScan,applyRemote,rewriteUnsentText,resolveTextConflict,streamSnapshot,transfer,saveTransfer,summary,evictConfirmedAttachments};
}
