import {CORE} from "./linkcore.js?v=0120";
import {classicZipLimits,makeZip,safeFilename,zipBlobEntry} from "./agent-artifacts.js?v=0120";
import {structuralLock} from "./task-scheduler.js?v=0120";
import {readJsonFile} from "./storage-json.js?v=0120";
const A=CORE.storage.archive, R=CORE.repositories;
const invalid=()=>{throw Error("invalid_storage_zip")};
const read=async(blob,start,end)=>new DataView(await blob.slice(start,end).arrayBuffer());
const decoder=new TextDecoder("utf-8",{fatal:true});
// Only accept the store-only ZIP format emitted by the storage exporter.
async function readMembers(blob,{valid=()=>true}={}){
 const check=()=>{if(!valid())throw Error("archive_cancelled")};
 if(blob.size<22||blob.size>classicZipLimits.maxBytes)invalid();
 const tail=await read(blob,Math.max(0,blob.size-65557),blob.size);let end=-1;
 for(let i=tail.byteLength-22;i>=0;i--)if(tail.getUint32(i,true)===0x06054b50&&i+22+tail.getUint16(i+20,true)===tail.byteLength){end=i;break}
 if(end<0||tail.getUint16(end+4,true)||tail.getUint16(end+6,true))invalid();
 const count=tail.getUint16(end+10,true),size=tail.getUint32(end+12,true),start=tail.getUint32(end+16,true);
 if(!count||count>classicZipLimits.maxEntries||count!==tail.getUint16(end+8,true)||start+size!==blob.size-tail.byteLength+end)invalid();
 const members=new Map(),names=new Set(),ranges=[];let p=start;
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
  ranges.push([l,from+bytes]);members.set(name,{blob:blob.slice(from,from+bytes),crc});p+=46+n+x+c;
 }
 if(p!==start+size)invalid();
 ranges.sort((a,b)=>a[0]-b[0]);let cursor=0;for(const [from,to] of ranges){if(from!==cursor)invalid();cursor=to}if(cursor!==start)invalid();
 for(const [name,entry] of members){check();if((await zipBlobEntry(name,entry.blob,valid)).crc!==entry.crc)invalid()}
 return members;
}

const segment=s=>typeof s==="string"&&s.length>0&&s.length<=255&&s!=="."&&s!==".."&&!/[\\/\u0000-\u001f\u007f]/u.test(s)&&!/[. ]$/.test(s)&&!/[<>:"|?*]/u.test(s)&&! /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s);
const pathKey=p=>p.map(x=>x.normalize("NFC").toLowerCase()).join("/");
const assertPath=p=>{if(!Array.isArray(p)||!p.length||p.length>A.maxDepth||!p.every(segment))invalid();return p};
async function owned(root,owner){const m=await readJsonFile(await root.getFileHandle(CORE.storage.manifest));if(m.owner!==owner||m.schema!==CORE.schema)throw Error("mismatch")}
async function enumerate(dir,visit,path=[]){for await(const [name,entry] of dir.entries()){const next=assertPath([...path,name]);await visit(next,entry);if(entry.kind==="directory")await enumerate(entry,visit,next);else if(entry.kind!=="file")invalid()}}
async function child(root,path){let dir=root;for(const name of path)dir=await dir.getDirectoryHandle(name,{create:true});return dir}
async function put(root,path,blob){const dir=await child(root,path.slice(0,-1)),file=await dir.getFileHandle(path.at(-1),{create:true}),w=await file.createWritable();try{await blob.stream().pipeTo(w)}catch(e){try{await w.abort()}catch{}throw e}}
async function copy(from,to){await enumerate(from,async(path,entry)=>{if(entry.kind==="directory")await child(to,path);else await put(to,path,await entry.getFile())})}
async function remove(root,name){try{await root.removeEntry(name,{recursive:true})}catch(e){if(e.name!=="NotFoundError")throw e}}
async function directory(root){try{return await root.getDirectoryHandle(R.directory)}catch(e){if(e.name==="NotFoundError")return null;throw e}}
export async function exportStorageZip(root,owner,{progress=()=>{}}={}){
 return structuralLock(async()=>{await owned(root,owner);const base=await directory(root),rows=[],entries=[];let bytes=0;
 if(base)await enumerate(base,async(path,entry)=>{if(rows.length>=classicZipLimits.maxEntries-1)throw Error("archive_limit");const row={path,kind:entry.kind};if(entry.kind==="file"){const file=await entry.getFile();bytes+=file.size;if(bytes>classicZipLimits.maxBytes)throw Error("archive_limit");row.member="f"+entries.length+".bin";row.size=file.size;entries.push(await zipBlobEntry(row.member,file,()=>true))}rows.push(row);progress(rows.length,0)});
 const manifest=new Blob([JSON.stringify({schema:A.schema,owner,rows})],{type:"application/json"});
 if(manifest.size>CORE.agentAPI.ai.documentReadBytes)throw Error("archive_limit");
 entries.unshift(await zipBlobEntry(A.manifest,manifest,()=>true));return makeZip(entries,classicZipLimits)});
}
export async function validateStorageZip(file,owner){
 const members=await readMembers(file),entry=members.get(A.manifest);if(!entry||entry.blob.size>CORE.agentAPI.ai.documentReadBytes)invalid();
 const data=JSON.parse(decoder.decode(await entry.blob.arrayBuffer()));if(data?.schema!==A.schema||data.owner!==owner||!Array.isArray(data.rows)||data.rows.length>=classicZipLimits.maxEntries)invalid();
 const used=new Set([A.manifest]),paths=new Map(),rows=[];
 for(const row of data.rows){const path=assertPath(row?.path),key=pathKey(path);if(paths.has(key)||!["file","directory"].includes(row.kind))invalid();const parent=paths.get(pathKey(path.slice(0,-1)));if(path.length>1&&(parent?.kind!=="directory"||parent.path.join("/")!==path.slice(0,-1).join("/")))invalid();
 let blob;if(row.kind==="file"){if(!/^f\d+\.bin$/.test(row.member)||used.has(row.member))invalid();const e=members.get(row.member);if(!e||e.blob.size!==row.size)invalid();used.add(row.member);blob=e.blob;
 if(path.at(-1)===R.manifest&&/^repo_[0-9a-f-]{36}$/.test(path.at(-2)||"")){if(blob.size>CORE.agentAPI.ai.documentReadBytes)invalid();const m=JSON.parse(decoder.decode(await blob.arrayBuffer()));if(m.owner!==owner||m.id!==path.at(-2)||m.schema!==R.schema)invalid()}}
 const parsed={path,kind:row.kind,blob};paths.set(key,parsed);rows.push(parsed)}
 if(used.size!==members.size)invalid();return rows;
}
export async function importStorageZip(root,owner,rows,{progress=()=>{}}={}){
 return structuralLock(async()=>{await owned(root,owner);
 // Stage both the new tree and a durable copy of the current tree outside repositories.
 // Never delete or rewrite the root manifest, selected path, or binding.
 const id=A.backupPrefix+crypto.randomUUID(),stage=await root.getDirectoryHandle(id,{create:true});
 let changing=false,restored=false,hadPrevious=false;try{const incoming=await stage.getDirectoryHandle("incoming",{create:true}),backup=await stage.getDirectoryHandle("original",{create:true});let done=0;
 for(const row of rows){if(row.kind==="directory")await child(incoming,row.path);else await put(incoming,row.path,row.blob);progress(++done,rows.length)}
 const previous=await directory(root);hadPrevious=!!previous;if(previous)await copy(previous,backup);
 changing=true;await remove(root,R.directory);await copy(incoming,await root.getDirectoryHandle(R.directory,{create:true}));changing=false;
 }catch(e){if(changing){try{const backup=await stage.getDirectoryHandle("original");await remove(root,R.directory);if(hadPrevious)await copy(backup,await root.getDirectoryHandle(R.directory,{create:true}));restored=true}catch{throw Object.assign(Error("storage_restore_recovery"),{recovery:true})}}if(!changing||restored)try{await remove(root,id)}catch{}throw e}
 try{await remove(root,id)}catch{}return true;
 });
}
