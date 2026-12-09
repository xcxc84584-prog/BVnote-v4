import {CORE} from "./linkcore.js?v=0123";
import {classicZipLimits,makeZip,safeFilename,zipBlobEntry} from "./agent-artifacts.js?v=0123";
import {structuralLock} from "./task-scheduler.js?v=0123";
import {readJsonFile} from "./storage-json.js?v=0123";
const A=CORE.storage.archive, R=CORE.repositories;
const invalid=(code="invalid_storage_zip")=>{throw Error(code)};
export function storageZipDiagnostic(error){const code=error?.code||error?.message;const names={NotAllowedError:"permission",SecurityError:"permission",QuotaExceededError:"quota",NotReadableError:"read",NotFoundError:"read",NoModificationAllowedError:"write",InvalidModificationError:"write",AbortError:"interrupted"};const codes={archive_owner_mismatch:"owner",archive_schema_mismatch:"schema",archive_manifest_missing:"format",archive_crc_mismatch:"checksum",archive_path_invalid:"path",archive_path_collision:"path",invalid_storage_zip:"format",invalid_filename:"path",archive_limit:"limit",artifact_size_limit:"limit",duplicate_filename:"path",mismatch:"root",invalid_json:"format",archive_write_size_mismatch:"write"};return Object.hasOwn(codes,code)?codes[code]:Object.hasOwn(names,error?.name)?names[error.name]:error instanceof SyntaxError?"format":["mkdir","stage_create","stage_incoming","stage_backup","file_open","writer_open","file_write","file_close","file_verify","remove"].includes(error?.archiveStep)?"write":error?.archiveStep==="source_read"?"read":"operation"}
const read=async(blob,start,end)=>new DataView(await blob.slice(start,end).arrayBuffer());
const decoder=new TextDecoder("utf-8",{fatal:true});
// Only accept the store-only ZIP format emitted by the storage exporter.
async function readMembers(blob,{signal,report=()=>{}}={}){
 const check=()=>signal?.throwIfAborted(),valid=()=>!signal?.aborted;
 check();report("validate",0,0,0,0);
 if(blob.size>classicZipLimits.maxBytes)invalid("archive_limit");if(blob.size<22)invalid();
 const tail=await read(blob,Math.max(0,blob.size-65557),blob.size);let end=-1;
 for(let i=tail.byteLength-22;i>=0;i--)if(tail.getUint32(i,true)===0x06054b50&&i+22+tail.getUint16(i+20,true)===tail.byteLength){end=i;break}
 if(end<0||tail.getUint16(end+4,true)||tail.getUint16(end+6,true))invalid();
 const count=tail.getUint16(end+10,true),size=tail.getUint32(end+12,true),start=tail.getUint32(end+16,true);
 if(!count||count>classicZipLimits.maxEntries||count!==tail.getUint16(end+8,true)||start+size!==blob.size-tail.byteLength+end)invalid();
 const members=new Map(),names=new Set(),ranges=[];let p=start;report("validate",0,count,0,0);
 for(let i=0;i<count;i++){
  check();if(p+46>start+size)invalid();
  const h=await read(blob,p,p+46);if(h.getUint32(0,true)!==0x02014b50||h.getUint16(8,true)!==0x800||h.getUint16(10,true)!==0||h.getUint16(34,true))invalid();
  const crc=h.getUint32(16,true),bytes=h.getUint32(24,true),n=h.getUint16(28,true),x=h.getUint16(30,true),c=h.getUint16(32,true),l=h.getUint32(42,true);
  if(h.getUint32(20,true)!==bytes||p+46+n+x+c>start+size||l+30>start)invalid();
  const name=safeFilename(decoder.decode(await blob.slice(p+46,p+46+n).arrayBuffer())),key=name.normalize("NFC").toLowerCase();
  if(names.has(key))invalid();names.add(key);
  const local=await read(blob,l,l+30);
  if(local.getUint32(0,true)!==0x04034b50||local.getUint16(6,true)!==0x800||local.getUint16(8,true)||local.getUint32(14,true)!==crc||local.getUint32(18,true)!==bytes||local.getUint32(22,true)!==bytes||local.getUint16(26,true)!==n)invalid();
  const from=l+30+n+local.getUint16(28,true);
  if(from+bytes>start||decoder.decode(await blob.slice(l+30,l+30+n).arrayBuffer())!==name)invalid();
  ranges.push([l,from+bytes]);members.set(name,{blob:blob.slice(from,from+bytes),crc});p+=46+n+x+c;report("validate",i+1,count,0,0);
 }
 if(p!==start+size)invalid();
 ranges.sort((a,b)=>a[0]-b[0]);let cursor=0;for(const [from,to] of ranges){if(from!==cursor)invalid();cursor=to}if(cursor!==start)invalid();
 let checked=0,bytes=0;const totalBytes=[...members.values()].reduce((n,e)=>n+e.blob.size,0);report("verify",0,count,0,totalBytes);
 for(const [name,entry] of members){check();if((await zipBlobEntry(name,entry.blob,valid,n=>{bytes+=n;report("verify",checked,count,bytes,totalBytes)})).crc!==entry.crc)invalid("archive_crc_mismatch");report("verify",++checked,count,bytes,totalBytes)}check();
 return members;
}

const segment=s=>typeof s==="string"&&s.length>0&&s.length<=255&&s!=="."&&s!==".."&&!/[\\/\u0000-\u001f\u007f]/u.test(s)&&!/[. ]$/.test(s)&&!/[<>:"|?*]/u.test(s)&&! /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s);
const pathKey=p=>p.map(x=>x.normalize("NFC").toLowerCase()).join("/");
const assertPath=p=>{if(!Array.isArray(p)||!p.length||p.length>A.maxDepth||!p.every(segment))invalid("archive_path_invalid");return p};
async function owned(root,owner){if(root.queryPermission&&await root.queryPermission({mode:"readwrite"})!=="granted")throw new DOMException("Permission denied","NotAllowedError");const m=await readJsonFile(await root.getFileHandle(CORE.storage.manifest));if(m.owner!==owner||m.schema!==CORE.schema)throw Error("mismatch")}
const check=signal=>signal?.throwIfAborted();
const reporter=progress=>(phase,done=0,total=0,bytes=0,totalBytes=0)=>progress(done,total,{phase,bytes,totalBytes});
async function enumerate(dir,visit,path=[],signal){check(signal);for await(const [name,entry] of dir.entries()){check(signal);const next=assertPath([...path,name]);await visit(next,entry);if(entry.kind==="directory")await enumerate(entry,visit,next,signal);else if(entry.kind!=="file")invalid()}check(signal)}
// Preserve only an allowlisted operation step; never log actual filenames or path contents.
async function io(step,fn){try{return await fn()}catch(error){const e=error instanceof Error?error:new Error("archive_io_failed");if(!e.archiveStep)Object.defineProperty(e,"archiveStep",{value:step,configurable:true});throw e}}
export function storageZipStep(error){return ["stage_create","stage_incoming","stage_backup","mkdir","file_open","writer_open","source_read","file_write","file_close","file_verify","remove"].includes(error?.archiveStep)?error.archiveStep:"unknown"}
async function child(root,path,signal){let dir=root;for(const name of path){check(signal);dir=await io("mkdir",()=>dir.getDirectoryHandle(name,{create:true}))}check(signal);return dir}
async function put(root,path,blob,signal,onBytes){
 const dir=await child(root,path.slice(0,-1),signal),file=await io("file_open",()=>dir.getFileHandle(path.at(-1),{create:true}));check(signal);
 const w=await io("writer_open",()=>file.createWritable());
 // Use native FileSystemWritableFileStream.write/close when available. A generic
 // WritableStream adapter gets exactly one writer for the entire file.
 let writer=null,closed=false;try{
  const native=typeof w.write==="function"&&typeof w.close==="function";
  if(!native)writer=await io("writer_open",()=>w.getWriter());
  const sink=writer||w;
  for(let offset=0;offset<blob.size;){check(signal);const end=Math.min(offset+A.writeChunkBytes,blob.size);
   const chunk=await io("source_read",()=>blob.slice(offset,end).arrayBuffer());check(signal);
   await io("file_write",()=>sink.write(new Uint8Array(chunk)));offset=end;onBytes(chunk.byteLength);check(signal);
  }
  check(signal);await io("file_close",()=>sink.close());closed=true;check(signal);
  const size=await io("file_verify",async()=> (await file.getFile()).size);
  if(size!==blob.size)await io("file_verify",()=>{throw Error("archive_write_size_mismatch")});
 }catch(e){if(!closed)try{await (writer||w).abort()}catch{}throw e}
 finally{writer?.releaseLock()}
}

async function collect(dir,signal,report,phase,limit=false){const rows=[],seen=new Set();let bytes=0;report(phase,0,0,0,0);if(dir)await enumerate(dir,async(path,entry)=>{const key=pathKey(path);if(limit&&seen.has(key))invalid("archive_path_collision");seen.add(key);if(limit&&rows.length>=classicZipLimits.maxEntries-1)throw Error("archive_limit");const row={path,kind:entry.kind};if(entry.kind==="file"){row.blob=await entry.getFile();bytes+=row.blob.size;if(limit&&bytes>classicZipLimits.maxBytes)throw Error("archive_limit")}rows.push(row);report(phase,rows.length,0,bytes,0)},[],signal);check(signal);return rows}
const sizeOf=rows=>rows.reduce((n,row)=>n+(row.blob?.size||0),0);
async function writeRows(rows,to,signal,report,phase){let done=0,bytes=0,totalBytes=sizeOf(rows);report(phase,0,rows.length,0,totalBytes);for(const row of rows){check(signal);if(row.kind==="directory")await child(to,row.path,signal);else await put(to,row.path,row.blob,signal,n=>{bytes+=n;report(phase,done,rows.length,bytes,totalBytes)});report(phase,++done,rows.length,bytes,totalBytes)}check(signal)}
async function remove(root,name){try{await io("remove",()=>root.removeEntry(name,{recursive:true}))}catch(e){if(e.name!=="NotFoundError")throw e}}
async function directory(root){try{return await root.getDirectoryHandle(R.directory)}catch(e){if(e.name==="NotFoundError")return null;throw e}}
export async function exportStorageZip(root,owner,{progress=()=>{},signal}={}){
 const report=reporter(progress);return structuralLock(async()=>{check(signal);await owned(root,owner);const base=await directory(root),source=await collect(base,signal,report,"scan",true),rows=[],entries=[];let bytes=0;const totalBytes=sizeOf(source);report("pack",0,source.length,0,totalBytes);
 for(const item of source){check(signal);const row={path:item.path,kind:item.kind};if(item.kind==="file"){row.member="f"+entries.length+".bin";row.size=item.blob.size;entries.push(await zipBlobEntry(row.member,item.blob,()=>!signal?.aborted,n=>{bytes+=n;report("pack",rows.length,source.length,bytes,totalBytes)}))}rows.push(row);report("pack",rows.length,source.length,bytes,totalBytes)}
 const manifest=new Blob([JSON.stringify({schema:A.schema,owner,rows})],{type:"application/json"});
 if(manifest.size>CORE.agentAPI.ai.documentReadBytes)throw Error("archive_limit");
 check(signal);entries.unshift(await zipBlobEntry(A.manifest,manifest,()=>!signal?.aborted));check(signal);const blob=makeZip(entries,classicZipLimits);check(signal);return blob});
}
export async function validateStorageZip(file,owner,{progress=()=>{},signal}={}){
 const report=reporter(progress);check(signal);const members=await readMembers(file,{signal,report}),entry=members.get(A.manifest);if(!entry)invalid("archive_manifest_missing");if(entry.blob.size>CORE.agentAPI.ai.documentReadBytes)invalid("archive_limit");
 const data=JSON.parse(decoder.decode(await entry.blob.arrayBuffer()));if(!data||typeof data!=="object"||!Array.isArray(data.rows))invalid();if(data.schema!==A.schema)invalid("archive_schema_mismatch");if(data.owner!==owner)invalid("archive_owner_mismatch");if(data.rows.length>=classicZipLimits.maxEntries)invalid("archive_limit");
 const used=new Set([A.manifest]),paths=new Map(),rows=[];report("manifest",0,data.rows.length,0,0);
 for(const row of data.rows){check(signal);const path=assertPath(row?.path),key=pathKey(path);if(paths.has(key))invalid("archive_path_collision");if(!["file","directory"].includes(row.kind))invalid();const parent=paths.get(pathKey(path.slice(0,-1)));if(path.length>1&&(parent?.kind!=="directory"||parent.path.join("/")!==path.slice(0,-1).join("/")))invalid();
 let blob;if(row.kind==="file"){if(!/^f\d+\.bin$/.test(row.member)||used.has(row.member))invalid();const e=members.get(row.member);if(!e||e.blob.size!==row.size)invalid();used.add(row.member);blob=e.blob;
 if(path.at(-1)===R.manifest&&/^repo_[0-9a-f-]{36}$/.test(path.at(-2)||"")){if(blob.size>CORE.agentAPI.ai.documentReadBytes)invalid();const m=JSON.parse(decoder.decode(await blob.arrayBuffer()));if(m.owner!==owner)invalid("archive_owner_mismatch");if(m.schema!==R.schema)invalid("archive_schema_mismatch");if(m.id!==path.at(-2))invalid()}}
 const parsed={path,kind:row.kind,blob};paths.set(key,parsed);rows.push(parsed);report("manifest",rows.length,data.rows.length,0,0)}
 check(signal);if(used.size!==members.size)invalid();return rows;
}
export async function importStorageZip(root,owner,rows,{progress=()=>{},signal}={}){
 const report=reporter(progress);return structuralLock(async()=>{check(signal);await owned(root,owner);check(signal);report("stage",0,rows.length,0,sizeOf(rows));
 const id=A.backupPrefix+crypto.randomUUID(),stage=await io("stage_create",()=>root.getDirectoryHandle(id,{create:true}));
 let changing=false,restored=false,hadPrevious=false;
 try{check(signal);const incoming=await io("stage_incoming",()=>stage.getDirectoryHandle("incoming",{create:true})),backup=await io("stage_backup",()=>stage.getDirectoryHandle("original",{create:true}));
 await writeRows(rows,incoming,signal,report,"stage");
 const previous=await directory(root);hadPrevious=!!previous;const original=await collect(previous,signal,report,"backupScan");await writeRows(original,backup,signal,report,"backup");
 const staged=await collect(incoming,signal,report,"stageScan");check(signal);
 changing=true;await remove(root,R.directory);check(signal);await writeRows(staged,await root.getDirectoryHandle(R.directory,{create:true}),signal,report,"publish");check(signal);changing=false;report("finalize");
 }catch(e){if(changing){try{report("rollback");const backup=await stage.getDirectoryHandle("original"),saved=await collect(backup,undefined,report,"rollback");await remove(root,R.directory);if(hadPrevious)await writeRows(saved,await root.getDirectoryHandle(R.directory,{create:true}),undefined,report,"rollback");restored=true}catch{throw Object.assign(Error("storage_restore_recovery"),{recovery:true})}}if(!changing||restored)try{await remove(root,id)}catch{}throw e}
 try{await remove(root,id)}catch{}return true;
 });
}
