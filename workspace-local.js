import {CORE} from "./linkcore.js?v=0089";
import {createLocalCommit} from "./local-commit.js?v=0089";
import {saveLocalAttachment} from "./attachment-local.js?v=0089";
import {syncStream} from "./sync-snapshot.js?v=0089";
const W=CORE.workspace,A=CORE.agentAPI;
const validId=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const fail=reason=>new DOMException(reason,"InvalidStateError");
export function createWorkspaceLocal({descriptor,container,store,record=()=>{},valid=()=>true,writable=()=>true,track=()=>{}}){
 if(typeof container!=="string"||!container.split("/").every(x=>x.startsWith("repo_")&&validId(x.slice(5))))throw fail("invalid_workspace_path");
 const local=createLocalCommit({store,record});
 function check(){if(!valid())throw fail("storage_context_changed")}
 function validate(row){check();if(!validId(row?.id)||row.schema!==W.schema||typeof row.createdAt!=="string"||!Number.isFinite(Date.parse(row.createdAt))||typeof row.pinned!=="boolean")throw fail("invalid_local_message");if(new TextEncoder().encode(JSON.stringify(row)).length>A.maxFileBytes)throw new DOMException("too_large","QuotaExceededError")}
 async function append(row,blob){if(!writable())throw fail("commit_lock_unavailable");validate(row);if(row.kind===W.kinds.text&&typeof row.text==="string"&&blob===undefined)await local.change(descriptor,"messages",container,row.id,"create",row);else if(row.kind===W.kinds.file&&blob instanceof Blob&&row.size===blob.size&&typeof row.name==="string"&&typeof row.mime==="string"){try{await saveLocalAttachment(local,descriptor,container,row,blob)}catch(e){if(e.name!=="QuotaExceededError"||blob.size>A.transferMaxBytes||globalThis.navigator?.onLine===false)throw e;check();const reclaimed=await store.evictConfirmedAttachments(descriptor,container,{targetBytes:Math.max(1,blob.size)});check();try{record("storage","attachment_cache_evict",{ok:true,count:reclaimed.count,bytes:reclaimed.bytes})}catch{}if(!reclaimed.bytes)throw e;await saveLocalAttachment(local,descriptor,container,row,blob)}}else throw fail("invalid_local_message");check();return row}
 async function overlay(remote){check();const localRows=await store.list(descriptor,"messages",container,{includeDeleted:true});check();const merged=new Map(remote.map(r=>[r.id,r]));for(const r of localRows){if(!r.pending)continue;if(r.deleted)merged.delete(r.id);else merged.set(r.id,r.value)}return [...merged.values()]}
 async function blob(id){check();const row=await store.get(descriptor,"attachments",container,id);check();if(!row||row.deleted||!(row.value instanceof Blob))return null;const message=await store.get(descriptor,"messages",container,id);check();return row.pending||message?.pending?row.value:null}
 const stream=syncStream("messages",container);track(stream);track(syncStream("repositories",container));
 async function snapshot(){check();const rows=await store.streamSnapshot(descriptor,stream,"messages",container);check();return rows}
 async function rewrite(action,row,extra={}){if(!writable())throw fail("commit_lock_unavailable");check();const start=performance.now(),chainId=crypto.randomUUID();let ok=false;try{validate(row);const result=await store.rewriteUnsentText(descriptor,container,row.id,{action,expected:row,...extra});check();ok=true;return result?.value??null}finally{try{record("storage",CORE.storageProvider.syncUI.execution.events.localRewrite,{chainId,operation:action,ok,durationMs:Math.round(performance.now()-start)})}catch{}}}
 return {append,overlay,blob,snapshot,stream,update:(row,value)=>rewrite("update",row,{value}),remove:row=>rewrite("delete",row),move:(row,destination)=>rewrite("move",row,{destination}),container,get writable(){return writable()}};
}
