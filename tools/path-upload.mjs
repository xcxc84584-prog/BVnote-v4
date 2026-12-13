import {open,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {randomUUID,createHash} from "node:crypto";
import {CORE} from "../linkcore.js";
const A=CORE.agentAPI;
const fail=code=>Object.assign(Error(code),{code});
const digest=b=>createHash("sha256").update(b).digest("hex");
// A device-wide policy for authorized local transfers. Protocol frame limits remain independent.
export function createTransferPolicy({config=A.transferSettings,store=null,clock=()=>performance.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),record=()=>{}}={}){
 const validRate=n=>Number.isSafeInteger(n)&&n>=config.minThroughputMiB&&n<=config.maxThroughputMiB;
 const validLimit=n=>config.limitsMiB.includes(n);
 const saved=store?.load();let syncedOwner=typeof saved?.owner==="string"?saved.owner:null,syncedRevision=Number.isSafeInteger(saved?.revision)?saved.revision:-1;let current={throughputMiB:validRate(saved?.throughputMiB)?saved.throughputMiB:config.defaultThroughputMiB,limitMiB:validLimit(saved?.limitMiB)?saved.limitMiB:config.defaultLimitMiB},next=0;
 const status=()=>({...current});
 function sync(owner,value){if(typeof owner!=="string"||!owner||!Number.isSafeInteger(value?.revision)||value.revision<0||!validRate(value.throughputMiB)||!validLimit(value.limitMiB))throw fail("invalid_arguments");if(syncedOwner===owner&&value.revision<syncedRevision)return status();const next={throughputMiB:value.throughputMiB,limitMiB:value.limitMiB};if(syncedOwner===owner&&value.revision===syncedRevision&&JSON.stringify(next)===JSON.stringify(current))return status();if(store&&!store.save({...next,owner,revision:value.revision}))throw fail("transfer_settings_persist_failed");current=next;syncedOwner=owner;syncedRevision=value.revision;record({event:"transfer_settings_sync",ok:true,...current});return status()}
 function configure(patch){const keys=Object.keys(patch??{});if(keys.length!==1||keys.some(k=>k!=="throughputMiB"&&k!=="limitMiB")||("throughputMiB" in patch&&!validRate(patch.throughputMiB))||("limitMiB" in patch&&!validLimit(patch.limitMiB)))throw fail("invalid_arguments");const value={...current,...patch};if(store&&!store.save(value))throw fail("transfer_settings_persist_failed");current=value;syncedOwner=null;syncedRevision=-1;record({event:"transfer_settings_configure",ok:true,...current});return status()}
 async function pace(bytes,guard=()=>{}){guard();if(!Number.isSafeInteger(bytes)||bytes<0)throw fail("invalid_arguments");const now=clock();next=Math.max(now,next)+bytes/(current.throughputMiB*config.bytesPerMiB)*1000;const wait=next-now;if(wait>=config.minPaceWaitMs)await sleep(wait);guard()}
 return {status,configure,sync,limitBytes:()=>current.limitMiB*config.bytesPerMiB,pace};
}
export function createPathUploads({authorize,commit,now=Date.now,record=()=>{},transferPolicy=null}){
 const sessions=new Map();let queue=Promise.resolve();
 const maxChunk=Math.min(A.chunkBytes,A.ai.readBytes),limit=()=>transferPolicy?.limitBytes()??A.transferMaxBytes;
 const info=s=>({session:s.id,total:s.total,nextOffset:s.offset,chunkBytes:maxChunk,sha256:s.sha256,expiresAt:s.expiresAt,done:false});
 async function drop(s){sessions.delete(s.id);clearTimeout(s.timer);await s.handle.close().catch(()=>{});await rm(s.dir,{recursive:true,force:true})}
 async function run(op,b,{actor="local",guard=()=>{}}={}){guard();
 const started=performance.now();let ok=false,bytes=0;
 try{
 if(op==="start"){
 if(!Number.isSafeInteger(b.total)||b.total<1||b.total>limit()||!/^[a-f0-9]{64}$/.test(b.sha256||""))throw fail("invalid_upload");
 if(sessions.size>=A.maxActiveGrants||[...sessions.values()].reduce((n,s)=>n+s.total,0)+b.total>limit())throw fail("upload_limit");
 const target=await authorize(b.path,b.version);guard();
 const dir=await mkdtemp(path.join(tmpdir(),"cluster-upload-"));let handle;
 try{handle=await open(path.join(dir,"payload"),"wx+",0o600)}catch(e){await rm(dir,{recursive:true,force:true});throw e}
 try{guard()}catch(e){await handle.close().catch(()=>{});await rm(dir,{recursive:true,force:true});throw e}const s={id:randomUUID(),dir,handle,target,actor,total:b.total,sha256:b.sha256,offset:0,durableOffset:0,hash:createHash("sha256"),expiresAt:now()+A.uploadSessionSeconds*1000};sessions.set(s.id,s);
 s.timer=setTimeout(()=>{const p=queue.then(()=>sessions.has(s.id)?drop(s):undefined);queue=p.catch(()=>{})},A.uploadSessionSeconds*1000);s.timer.unref?.();ok=true;return info(s)
 }
 const s=sessions.get(b.session);if(!s||s.actor!==actor)throw fail("upload_not_found");if(now()>=s.expiresAt){await drop(s);throw fail("upload_expired")}
 if(op==="abort"){await drop(s);ok=true;return {aborted:true}}
 if(s.total>limit()){await drop(s);throw fail("upload_limit")}
 try{await authorize(s.target.path,s.target.version,s.target);guard()}catch(e){await drop(s);throw e}
 if(op==="status"){ok=true;return info(s)}
 if(op==="chunk"){
 if(b.offset!==s.offset||typeof b.content!=="string"||b.content.length>Math.ceil(maxChunk/3)*4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(b.content))throw fail("invalid_chunk");
 const data=Buffer.from(b.content,"base64");if(!data.length||data.length>maxChunk||s.offset+data.length>s.total||digest(data)!==b.sha256)throw fail("checksum_or_size_mismatch");
 try{await transferPolicy?.pace(data.length,guard);let pos=0;while(pos<data.length){guard();const w=await s.handle.write(data,pos,data.length-pos,s.offset+pos);if(!w.bytesWritten)throw fail("write_failed");pos+=w.bytesWritten}if(s.offset+data.length-s.durableOffset>=A.chunkBytes||s.offset+data.length===s.total){await s.handle.sync();s.durableOffset=s.offset+data.length}guard()}catch(e){await drop(s);throw e}
 s.hash.update(data);s.offset+=data.length;bytes=data.length;ok=true;return info(s)
 }
 if(op==="finish"){
 if(s.offset!==s.total)throw fail("upload_incomplete");
 if(s.hash.digest("hex")!==s.sha256){await drop(s);throw fail("checksum_mismatch")}
 try{const result=await commit(s.target,s.handle,s.total,s.sha256,guard);ok=true;return {...result,done:true}}finally{await drop(s)}
 }
 throw fail("invalid_operation")
 }finally{const durationMs=performance.now()-started;record({event:"path_upload",operation:op,ok,bytes,durationMs,KBps:durationMs>0?bytes/1024*1000/durationMs:null})}
 }
 return {call(op,b,context){const p=queue.then(()=>run(op,b,context));queue=p.catch(()=>{});return p},close(){const p=queue.then(async()=>{for(const s of sessions.values())await drop(s)});queue=p.catch(()=>{});return p}};
}
