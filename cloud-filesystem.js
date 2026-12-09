import {createNeonSync,hashBytes} from "./neon-incremental-sync.js?v=0122";
import {CloudReadCache} from "./cloud-read-cache.js?v=0122";
import {transportMetrics,validStorageUUID} from "./storage-telemetry.js?v=0122";
import {CORE} from "./linkcore.js?v=0122";
import {storageDescriptor,storageIdentity} from "./storage-provider.js?v=0122";
const C=CORE.storageProvider,A=CORE.agentAPI,D=CORE.agentStorage;
const folder=f=>f.mimeType===D.folderMime;
const fail=(name,message=name)=>new DOMException(message,name);
const invalid=()=>fail("InvalidStateError");
function validateName(name){if(typeof name!=="string"||!name.trim()||name==="."||name===".."||/[\\/\x00-\x1f\x7f]/.test(name)||new TextEncoder().encode(name).length>A.maxName)throw new TypeError("Invalid entry name")}
export function cloudError(code,status){
 const names={member_required:"NotAllowedError",not_found:"NotFoundError",reauthorize:"NotAllowedError",unauthorized:"NotAllowedError",forbidden:"NotAllowedError",outside_scope:"NotAllowedError",root_protected:"NotAllowedError",provider_forbidden:"NotAllowedError",directory_not_empty:"InvalidModificationError",storage_conflict:"InvalidModificationError",version_conflict:"InvalidModificationError",binding_changed:"InvalidStateError",too_large:"QuotaExceededError",timeout:"TimeoutError"};
 return fail(names[code]||(status===401||status===403?"NotAllowedError":"UnknownError"),code||"cloud_request_failed");
}
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function encode(blob){const bytes=new Uint8Array(await blob.arrayBuffer());let s="";for(const byte of bytes)s+=String.fromCharCode(byte);return btoa(s)}
function checkedFile(f){if(!f||typeof f.id!=="string"||!f.id||typeof f.name!=="string"||typeof f.mimeType!=="string")throw fail("DataError","invalid_metadata");return f}
function sizeOf(f){const n=f.size==null?NaN:Number(f.size);if(!Number.isSafeInteger(n)||n<0||n>A.transferMaxBytes)throw fail("QuotaExceededError");return n}
function checkVersion(f){if(f.version==null)throw fail("DataError","version_unavailable")}
export function createCloudRequest({getToken,fetcher=fetch,record=()=>{},signal,getChain=()=>null,basePath=C.cloud.basePath}){
 return async(op,body={},options={})=>{
  if(op!=="batch"&&!Object.hasOwn(A.operations,op))throw new TypeError("Unknown storage operation");
  signal?.throwIfAborted();const started=performance.now(),requestId=crypto.randomUUID(),route=basePath+"/"+op;
  const chainId=validStorageUUID(options.chainId)?options.chainId:getChain()?.chainId||crypto.randomUUID();let status=null,ok=false,trace=null,bytesIn=0,bytesOut=0;
  try{
   const token=await getToken();if(!token)throw fail("NotAllowedError","reauthorize");
   const payload=JSON.stringify({...body,chainId,requestId});bytesIn=new TextEncoder().encode(payload).length;
   const timeout=AbortSignal.timeout(A.timeoutMs),requestSignal=signal?AbortSignal.any([signal,timeout]):timeout;
   const response=await fetcher(CORE.apiOrigin+route,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:payload,cache:"no-store",signal:requestSignal});
   status=response.status;const raw=await response.text();bytesOut=new TextEncoder().encode(raw).length;
   let data;try{data=JSON.parse(raw)}catch{throw fail("DataError","invalid_response")}
   trace=validStorageUUID(data.trace)?data.trace:null;
   if(!response.ok||data.ok!==true){const e=cloudError(data.error,status);if(trace)e.diagnostic=trace;e.status=status;throw e}
   signal?.throwIfAborted();ok=true;return data;
  }finally{const durationMs=performance.now()-started;try{record("http",C.events.http,{chainId,requestId,operation:op,route,method:"POST",status,ok,trace,...transportMetrics(bytesIn,bytesOut,durationMs)});if(trace)record("storage","storage_trace",{chainId,requestId,trace,ok})}catch{}}
 };
}
class CloudContext{
 constructor(descriptor,request,{cacheReads=false,record=()=>{}}={}){this.record=record;this.cacheReads=cacheReads;this.directoryCache=new CloudReadCache({ttlMs:C.cache.directoryTtlMs,maxEntries:C.cache.maxEntries});this.metadataCache=new CloudReadCache({ttlMs:C.cache.metadataTtlMs,maxEntries:C.cache.maxEntries});this.descriptor=descriptor;this.identity=storageIdentity(descriptor);this.request=request;this.active=true;this.initialVerification=true;this.pending=new Map();this.listPending=new Map();this.created=new Map();this.freshFiles=new Set();this.neon=descriptor.provider===C.providers.neon?createNeonSync({request:(...args)=>this.call(...args),pageSize:A.maxList,chunkBytes:A.chunkBytes,maxDirectories:C.neon.sync.maxDirectories,maxDirectoryEntries:C.neon.sync.maxDirectoryEntries,maxBytes:C.neon.sync.maxCacheBytes,record,valid:()=>this.active}):null}
 async call(op,body,options){if(!this.active)throw invalid();const mutating=["mkdir","create","write","trash","upload_start","upload_chunk"].includes(op);if(mutating)this.invalidateCaches();try{const data=await this.request(op,body,options);if(!this.active)throw invalid();return data}catch(error){const e=Number.isInteger(error.status)?cloudError(error.message,error.status):error;if(e.name==="NotAllowedError"||e.name==="InvalidStateError"){this.neon?.clear();this.invalidateCaches()}else if(e.message==="version_conflict")this.invalidateCaches();throw e}finally{if(mutating)this.invalidateCaches()}}
 invalidateCaches(){this.directoryCache.clear();this.metadataCache.clear();this.listPending.clear()}
 cacheEvent(kind,hit){try{this.record("storage","cloud_"+kind+"_cache",{cache:hit?"hit":"miss"})}catch{}}
 async advisoryMetadata(id){if(!this.active)throw invalid();const hit=this.cacheReads?this.metadataCache.get(id):undefined;this.cacheEvent("metadata",!!hit);if(hit)return hit;const epoch=this.metadataCache.epoch,f=checkedFile((await this.call("metadata",{id})).file);if(this.cacheReads)this.metadataCache.put(id,f,epoch);return f}
 async verify(){if(this.initialVerification&&this.active){this.initialVerification=false;return "granted"}const result=await this.call("status",{});if(result.folder?.id!==this.descriptor.rootId)throw invalid();await this.call("metadata",{id:this.descriptor.rootId});return "granted"}
 async list(id,{fresh=false}={}){if(!this.active)throw invalid();if(this.neon)return this.neon.directory(id);const hit=this.cacheReads&&!fresh?this.directoryCache.get(id):undefined;if(this.cacheReads&&!fresh)this.cacheEvent("directory",!!hit);if(hit)return hit;const existing=fresh?null:this.listPending.get(id);if(existing)return existing;const epoch=this.directoryCache.epoch,task=this.scan(id);if(!fresh)this.listPending.set(id,task);try{const rows=await task;if(this.cacheReads&&!fresh){this.directoryCache.put(id,rows,epoch);for(const f of rows)this.metadataCache.put(f.id,f,epoch)}return rows}finally{if(this.listPending.get(id)===task)this.listPending.delete(id)}}
 invalidateList(id){this.invalidateCaches()}
 async scan(id){const out=[],tokens=new Set();let pageToken;do{const page=await this.call("list",{parentId:id,pageSize:A.maxList,...(pageToken?{pageToken}:{})});if(!Array.isArray(page.files))throw fail("DataError");out.push(...page.files.map(checkedFile));pageToken=page.nextPageToken;if(pageToken){if(typeof pageToken!=="string"||tokens.has(pageToken))throw fail("DataError","invalid_pagination");tokens.add(pageToken)}}while(pageToken);return out}
 async lookup(id,name,{fresh=false}={}){if(this.neon){const result=await this.call("list",{parentId:id,name});if(!Array.isArray(result.files)||result.files.length>1)throw fail("DataError","invalid_metadata");return result.files.length?checkedFile(result.files[0]):null}const key=JSON.stringify([id,name]),rows=(await this.list(id,{fresh})).filter(f=>f.name===name),recent=this.created.get(key);if(rows.length>1||(recent&&rows.length&&rows[0].id!==recent.id))throw fail("InvalidModificationError","storage_conflict");if(rows.length){this.created.delete(key);return rows[0]}if(recent){try{const file=checkedFile((await this.call("metadata",{id:recent.id})).file);if(file.name!==name)throw fail("NotFoundError");return file}catch(e){if(e.name!=="NotFoundError")throw e;this.created.delete(key)}}return null}
 rememberCreated(parent,file){this.created.set(JSON.stringify([parent,file.name]),file);if(!folder(file)&&String(file.size)==="0")this.freshFiles.add(file.id);this.invalidateList(parent)}
 forgetCreated(parent,name){const key=JSON.stringify([parent,name]),recent=this.created.get(key);if(recent)this.freshFiles.delete(recent.id);this.created.delete(key);this.invalidateList(parent)}
 async serialized(key,fn){const old=this.pending.get(key)||Promise.resolve();const next=old.catch(()=>{}).then(fn);this.pending.set(key,next);try{return await next}finally{if(this.pending.get(key)===next)this.pending.delete(key)}}
}
class CloudHandle{
 constructor(ctx,file,parentId){this.ctx=ctx;this.id=file.id;this.name=file.name;this.parentId=parentId;this.kind=folder(file)?"directory":"file";this.listedVersion=file.version==null?null:String(file.version);this.listedMetadata=file}
 get supportsRecursiveTrash(){return this.kind==="directory"}
 async isSameEntry(other){return other instanceof CloudHandle&&this.ctx.identity===other.ctx.identity&&this.id===other.id&&this.kind===other.kind}
 async queryPermission(){try{return await this.ctx.verify()}catch(e){if(e.name==="NotAllowedError"||e.name==="NotFoundError"||e.name==="InvalidStateError")return "denied";throw e}}
 async requestPermission(){return this.queryPermission()}
}
class CloudDirectory extends CloudHandle{
 async entry(name,kind,{create=false}={}){
  validateName(name);
  return this.ctx.serialized(JSON.stringify([this.id,name]),async()=>{
   let f=await this.ctx.lookup(this.id,name,{fresh:create});
   if(!f&&create){const data=await this.ctx.call(kind==="directory"?"mkdir":"create",{parentId:this.id,name,...(kind==="file"?{content:""}:{})});f=checkedFile(data.file);this.ctx.rememberCreated(this.id,f)}
   if(!f)throw fail("NotFoundError");
   if(folder(f)!==(kind==="directory"))throw fail("TypeMismatchError");
   return makeHandle(this.ctx,f,this.id);
  });
 }
 async createExclusiveFile(name,data){validateName(name);const blob=data instanceof Blob?data:new Blob([data]);if(blob.size>A.maxFileBytes)throw fail("QuotaExceededError");return this.ctx.serialized(JSON.stringify([this.id,name]),async()=>{if(await this.ctx.lookup(this.id,name,{fresh:true}))throw fail("InvalidModificationError","storage_conflict");const f=checkedFile((await this.ctx.call("create",{parentId:this.id,name,content:await encode(blob)})).file);if(folder(f)||f.name!==name)throw fail("DataError","invalid_metadata");this.ctx.rememberCreated(this.id,f);return makeHandle(this.ctx,f,this.id)})}
 get directWriteMaxBytes(){return A.maxFileBytes}
 async writeFileContent(name,data){validateName(name);const blob=data instanceof Blob?data:new Blob([data]);return this.ctx.serialized(JSON.stringify([this.id,name]),async()=>{const f=await this.ctx.lookup(this.id,name,{fresh:true});if(!f&&blob.size<=A.maxFileBytes){const result=checkedFile((await this.ctx.call("create",{parentId:this.id,name,content:await encode(blob)})).file);if(folder(result)||result.name!==name)throw fail("DataError","invalid_metadata");this.ctx.rememberCreated(this.id,result);return}if(!f){if(this.ctx.descriptor.provider!==C.providers.neon)throw fail("QuotaExceededError");const created=checkedFile((await this.ctx.call("create",{parentId:this.id,name,content:""})).file);this.ctx.rememberCreated(this.id,created);const handle=makeHandle(this.ctx,created,this.id),w=await handle.createWritable();try{await w.write(blob);await w.close()}catch(e){try{await w.abort()}catch{}throw e}return}if(folder(f))throw fail("TypeMismatchError");const handle=makeHandle(this.ctx,f,this.id),w=await handle.createWritable();try{await w.write(blob);await w.close()}catch(e){try{await w.abort()}catch{}throw e}})}
 getDirectoryHandle(name,options){return this.entry(name,"directory",options)}
 getFileHandle(name,options){return this.entry(name,"file",options)}
 async listMetadata(){if(!this.ctx.neon)throw fail("NotSupportedError");return this.ctx.list(this.id)}
 get incrementalMetadata(){return !!this.ctx.neon}
 async *entries(){const rows=await this.ctx.list(this.id),seen=new Map();for(const f of rows){const prior=seen.get(f.name);if(prior&&prior.id!==f.id)throw fail("InvalidModificationError","storage_conflict");seen.set(f.name,f)}for(const f of seen.values()){if(!this.ctx.active)throw invalid();yield [f.name,makeHandle(this.ctx,f,this.id)]}}
 async *keys(){for await(const [name] of this.entries())yield name}
 async *values(){for await(const [,handle] of this.entries())yield handle}
 [Symbol.asyncIterator](){return this.entries()}
 async removeEntry(name,{recursive=false}={}){validateName(name);return this.ctx.serialized(JSON.stringify([this.id,name]),async()=>{const f=await this.ctx.lookup(this.id,name,{fresh:true});if(!f)throw fail("NotFoundError");await this.ctx.call("trash",{id:f.id,confirm:true,recursive:recursive===true});this.ctx.forgetCreated(this.id,name)})}
}
class CloudFile extends CloudHandle{
 get listedRevision(){return this.ctx.neon?this.listedVersion:null}
 async metadata(options){const f=checkedFile((await this.ctx.call("metadata",{id:this.id},options)).file);if(f.id!==this.id||folder(f))throw fail("TypeMismatchError");return f}
 async getFile(options={}){
  for(let attempt=0;;attempt++){try{return await this.readSnapshot(options)}catch(e){if(e.message!=="version_conflict"||options.useListedMetadata||attempt>=A.retryDelays.length||!this.ctx.active)throw e;this.ctx.invalidateCaches();await new Promise(resolve=>setTimeout(resolve,A.retryDelays[attempt]))}}
 }
 async readRange(offset,length,options={}){if(!this.ctx.neon){const f=await this.getFile(options);return f.slice(offset,offset+length)}const f=await this.metadata(options);if(options.version&&f.version!==options.version)throw fail("InvalidModificationError","version_conflict");return this.ctx.neon.range(f,offset,length,options)}
 async readSnapshot({expectedSize,onProgress,chainId,useListedMetadata=false,shouldStop}={}){
  const options=validStorageUUID(chainId)?{chainId}:undefined;
  const publish=(bytes,total)=>{try{onProgress?.({bytes,total})}catch{}};
  if(this.ctx.neon){const f=await this.metadata(options),size=sizeOf(f);checkVersion(f);if(useListedMetadata&&this.listedVersion!==null&&f.version!==this.listedVersion)throw fail("InvalidModificationError","version_conflict");if(expectedSize!==undefined&&size!==expectedSize)throw fail("InvalidModificationError","attachment_size_mismatch");publish(0,size);const blob=await this.ctx.neon.range(f,0,size,{...options,shouldStop,onProgress:publish});return new File([blob],this.name,{type:f.mimeType,lastModified:Date.parse(f.modifiedTime)||0})}
  const listed=this.listedMetadata,small=useListedMetadata&&listed?.size!=null&&Number.isSafeInteger(Number(listed.size))&&Number(listed.size)>=0&&Number(listed.size)<=A.maxFileBytes&&listed.version!=null;
  let f=small?listed:this.ctx.cacheReads&&!options?await this.ctx.advisoryMetadata(this.id):await this.metadata(options);if(f.id!==this.id||folder(f))throw fail("TypeMismatchError");const size=sizeOf(f);checkVersion(f);if(expectedSize!==undefined&&size!==expectedSize)throw fail("InvalidModificationError","attachment_size_mismatch");const parts=[];publish(0,size);
  if(size<=A.maxFileBytes){const r=await this.ctx.call("read",{id:this.id},options),bytes=decode(r.content),snapshot=checkedFile(r.file);checkVersion(snapshot);if(snapshot.id!==this.id||snapshot.name!==this.name||folder(snapshot))throw fail("DataError","invalid_metadata");if(small&&String(snapshot.version)!==String(listed.version))throw fail("InvalidModificationError","version_conflict");if(bytes.length!==sizeOf(snapshot))throw fail("InvalidModificationError","version_conflict");if(r.integrity){if(r.integrity.algorithm!=="SHA-256"||typeof r.integrity.digest!=="string"||!/^[0-9a-f]{64}$/.test(r.integrity.digest))throw fail("DataError","invalid_integrity");const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");if(digest!==r.integrity.digest)throw fail("DataError","content_integrity_failed")}else{const after=await this.metadata(options);if(String(after.version)!==String(snapshot.version)||sizeOf(after)!==bytes.length)throw fail("InvalidModificationError","version_conflict")}if(expectedSize!==undefined&&bytes.length!==expectedSize)throw fail("InvalidModificationError","attachment_size_mismatch");f=snapshot;parts.push(bytes);publish(bytes.length,bytes.length)}
  else{let offset=0;while(offset<size){shouldStop?.();const r=await this.ctx.call("download_chunk",{id:this.id,offset,length:A.chunkBytes,version:f.version},options),bytes=decode(r.content);if(String(r.version)!==String(f.version))throw fail("InvalidModificationError","version_conflict");if(r.id!==this.id||r.total!==size||r.offset!==offset||r.nextOffset!==offset+bytes.length||!bytes.length||r.nextOffset>size||r.done!==(r.nextOffset===size))throw fail("DataError","invalid_chunk");parts.push(bytes);offset=r.nextOffset;publish(offset,size)}const after=await this.metadata(options);if(String(after.version)!==String(f.version)||sizeOf(after)!==size)throw fail("InvalidModificationError","version_conflict")}
  return new File(parts,this.name,{type:f.mimeType,lastModified:Date.parse(f.modifiedTime)||0});
 }
 async createWritable({keepExistingData=false}={}){
  const f=await this.metadata();checkVersion(f);
  const initial=keepExistingData?await this.getFile():new Blob();
  if(keepExistingData&&String((await this.metadata()).version)!==String(f.version))throw fail("InvalidModificationError","version_conflict");
  const firstWrite=!keepExistingData&&sizeOf(f)===0&&this.ctx.freshFiles.delete(this.id);return new CloudWritable(this,f.version,initial,firstWrite);
 }
 async commit(data,version,firstWrite=false){
  if(data.size>A.transferMaxBytes)throw fail("QuotaExceededError");
  if(data.size<=A.maxFileBytes){const content=await encode(data);try{await this.ctx.call("write",{id:this.id,version,content})}catch(e){if(!firstWrite||e.message!=="version_conflict")throw e;const latest=await this.metadata();checkVersion(latest);if(sizeOf(latest)!==0||latest.name!==this.name||String(latest.version)===String(version))throw e;await this.ctx.call("write",{id:this.id,version:latest.version,content})}return}
  if(this.ctx.neon){const hashes=[];for(let offset=0;offset<data.size;offset+=A.chunkBytes)hashes.push(await hashBytes(await data.slice(offset,offset+A.chunkBytes).arrayBuffer()));
   const uploadId=crypto.randomUUID(),body={id:this.id,parentId:this.parentId,name:this.name,total:data.size,version,hashes,uploadId};
   const retryable=e=>e.name==="TypeError"||e.name==="TimeoutError"||e.name==="AbortError"||e.name==="UnknownError"||e.status>=500;
   let start;for(let attempt=0;;attempt++){try{start=await this.ctx.call("upload_start",body);break}catch(e){if(!retryable(e)||!this.ctx.active||attempt>=A.retryDelays.length)throw e;try{const state=await this.ctx.call("upload_status",{session:uploadId});start={...state,session:uploadId,chunkBytes:A.chunkBytes};break}catch(statusError){if(statusError.message!=="upload_expired_or_completed"&&!retryable(statusError))throw statusError}await new Promise(r=>setTimeout(r,A.retryDelays[attempt]))}}
   const verify=(r,offset)=>{if(r.total!==data.size||!Number.isSafeInteger(r.nextOffset)||r.nextOffset<offset||r.nextOffset>data.size||r.nextOffset!==data.size&&r.nextOffset%A.chunkBytes!==0||r.done===true&&r.nextOffset!==data.size||r.nextOffset===data.size&&(r.done!==true||r.file?.id!==this.id))throw fail("DataError","invalid_chunk")};
   if(start.session!==uploadId||start.chunkBytes!==A.chunkBytes)throw fail("DataError","invalid_upload_session");verify(start,0);let offset=start.nextOffset;
   while(offset<data.size){const end=Math.min(data.size,offset+A.chunkBytes),content=await encode(data.slice(offset,end));let r;for(let attempt=0;;attempt++){try{r=await this.ctx.call("upload_chunk",{session:uploadId,offset,content});break}catch(e){if(!retryable(e)||!this.ctx.active||attempt>=A.retryDelays.length)throw e;await new Promise(resolve=>setTimeout(resolve,A.retryDelays[attempt]));const status=await this.ctx.call("upload_status",{session:uploadId});verify(status,offset);if(status.nextOffset>offset){r=status;break}}}verify(r,end);offset=r.nextOffset}return;
  }
  const start=await this.ctx.call("upload_start",{id:this.id,parentId:this.parentId,name:this.name,total:data.size,version});
  if(typeof start.session!=="string"||start.nextOffset!==0||start.total!==data.size||start.chunkBytes!==A.chunkBytes)throw fail("DataError","invalid_upload_session");
  let offset=0;while(offset<data.size){const end=Math.min(data.size,offset+A.chunkBytes);const r=await this.ctx.call("upload_chunk",{session:start.session,offset,content:await encode(data.slice(offset,end))});if(r.total!==data.size||r.nextOffset!==end||r.done!==(end===data.size)||(r.done&&r.file?.id!==this.id))throw fail("DataError","invalid_chunk");offset=end}
 }
}
const makeHandle=(ctx,f,parentId)=>folder(f)?new CloudDirectory(ctx,f,parentId):new CloudFile(ctx,f,parentId);
function zeroParts(size){const block=new Uint8Array(Math.min(size,A.chunkBytes)),parts=[];for(let remaining=size;remaining>0;remaining-=block.length)parts.push(block.subarray(0,Math.min(remaining,block.length)));return parts}
class CloudWritable{
 constructor(file,version,data,firstWrite=false){this.file=file;this.version=version;this.firstWrite=firstWrite;this.data=data;this.position=0;this.state="open";this.queue=Promise.resolve()}
 enqueue(fn){if(this.state!=="open")return Promise.reject(invalid());const job=this.queue.then(fn);this.queue=job;return job}
 seek(position){return this.enqueue(()=>{this.checkSize(position);this.position=position})}
 truncate(size){return this.enqueue(()=>this.resize(size))}
 checkSize(n){if(!Number.isSafeInteger(n)||n<0)throw new TypeError("Invalid position");if(n>A.transferMaxBytes)throw fail("QuotaExceededError")}
 resize(size){this.checkSize(size);this.data=size<=this.data.size?this.data.slice(0,size):new Blob([this.data,...zeroParts(size-this.data.size)]);this.position=Math.min(this.position,size)}
 write(value){return this.enqueue(async()=>{
  if(value&&typeof value==="object"&&!(value instanceof Blob)&&!(value instanceof ArrayBuffer)&&!ArrayBuffer.isView(value)){
   if(value.type==="seek"){this.checkSize(value.position);this.position=value.position;return}
   if(value.type==="truncate"){this.resize(value.size);return}
   if(value.type!=="write"||!Object.hasOwn(value,"data"))throw new TypeError("Invalid write");
   if(value.position!==undefined){this.checkSize(value.position);this.position=value.position}value=value.data;
  }
  if(typeof value!=="string"&&!(value instanceof Blob)&&!(value instanceof ArrayBuffer)&&!ArrayBuffer.isView(value))throw new TypeError("Invalid data");
  const chunk=new Blob([value]),end=this.position+chunk.size;this.checkSize(end);
  if(this.position>this.data.size){const pos=this.position;this.resize(pos);this.position=pos}
  this.data=new Blob([this.data.slice(0,this.position),chunk,this.data.slice(end)]);this.position=end;
 })}
 async close(){if(this.state!=="open")throw invalid();this.state="closing";try{await this.queue;await this.file.commit(this.data,this.version,this.firstWrite);this.state="closed"}catch(e){this.state="failed";throw e}finally{this.data=new Blob()}}
 async abort(){if(this.state==="closing"||this.state==="closed")throw invalid();this.state="aborted";try{await this.queue}catch{}this.data=new Blob()}
}
export async function openCloudFilesystem({owner,request,rootId,cacheReads=false,record,provider=C.providers.cloud}){
 if(typeof request!=="function")throw new TypeError("Storage request required");
 const status=await request("status",{}),id=status.folder?.id;
 if(rootId&&rootId!==id)throw invalid();
 const descriptor=storageDescriptor({provider,owner,rootId:id}),ctx=new CloudContext(descriptor,request,{cacheReads,record});
 const root=checkedFile((await ctx.call("metadata",{id})).file);
 if(root.id!==id||!folder(root))throw fail("TypeMismatchError");
 return {descriptor,root:makeHandle(ctx,root,null),dispose(){ctx.active=false;ctx.neon?.clear();ctx.invalidateCaches()}};
}
