import {CORE} from "./linkcore.js?v=0157";
import {limits as C,isAttachment,attachmentFiles} from "./study-model.js?v=0157";
import {makeZip,zipBlobEntry} from "./agent-artifacts.js?v=0157";
import {readStoredZip} from "./workspace-chat-zip.js?v=0157";
import {messageRole,messageRoles,isMessageRole} from "./message-role.js?v=0157";
import {readIndex} from "./workspace-index.js?v=0157";
import {writeStorageFile} from "./storage-json.js?v=0157";
const R=CORE.repositories,W=CORE.workspace,B=CORE.storage.backup;
export const mapZipLimits=Object.freeze({maxBytes:B.maxBytes,maxEntries:B.maxEntries,maxFileBytes:B.maxFileBytes,maxManifestBytes:16*1024*1024,maxNodes:1000,maxCoordinate:1e8});
const L=mapZipLimits,invalid=()=>{throw Error("invalid_map_zip")},limit=()=>{throw Error("archive_limit")};
const check=valid=>{if(!valid())throw Error("archive_cancelled")};
const filename=(value,max=255)=>typeof value==="string"&&value.trim().length>0&&value.length<=max&&!/[\\/\x00-\x1f]/.test(value);
const mime=value=>typeof value==="string"&&value.length<=255&&!/[\x00-\x1f\x7f]/.test(value);
const coord=value=>Number.isFinite(value)&&Math.abs(value)<=L.maxCoordinate;
function metadata(row){
 const name=row.name,description=row.description??"",icon=row.icon??R.icons[0];
 if(typeof name!=="string"||!name.trim()||name.length>R.nameMax||typeof description!=="string"||description.length>R.descriptionMax||!R.icons.includes(icon))invalid();
 return {name,description,icon};
}
function message(row){
 if(!row||!Object.values(W.kinds).includes(row.kind)||!isMessageRole(row.role)||typeof row.createdAt!=="string"||!Number.isFinite(Date.parse(row.createdAt)))invalid();
 const out={kind:row.kind,role:row.role,createdAt:new Date(row.createdAt).toISOString(),pinned:row.pinned===true};
 if(row.role===messageRoles.agent&&typeof row.agentName==="string"){if(row.agentName.length>1024)invalid();out.agentName=row.agentName}
 if(row.kind===W.kinds.text){if(typeof row.text!=="string")invalid();out.text=row.text}
 return out;
}
function portableFile(row){if(!filename(row?.name)||!mime(row.mime)||!Number.isSafeInteger(row.size)||row.size<0)invalid();if(row.size>L.maxFileBytes)limit();return {name:row.name,mime:row.mime,size:row.size}}
export function validateMapManifest(data,members){
 if(!data||data.schema!=="cluster-note-map"||data.version!==1||!Array.isArray(data.nodes)||!data.nodes.length||!Array.isArray(data.links))invalid();
 if(data.nodes.length>L.maxNodes||data.links.length>L.maxEntries)limit();
 const nodes=[],ids=new Map(),used=new Set(["map.json"]);
 function take(name,size,type){if(typeof name!=="string"||!/^data-[0-9]{6}$/.test(name)||used.has(name))invalid();const entry=members.get(name);if(!entry||entry.blob.size!==size)invalid();used.add(name);return entry.blob.slice(0,size,type)}
 function file(row){const m=portableFile(row);return {...m,file:take(row.member,m.size,m.mime)}}
 for(const n of data.nodes){
  if(!n||typeof n.id!=="string"||!/^n[0-9]+$/.test(n.id)||ids.has(n.id)||!["root","chat","attachment"].includes(n.type)||!coord(n.x)||!coord(n.y))invalid();
  if((n.type==="root")!==(n.parent===null)||n.parent!==null&&typeof n.parent!=="string")invalid();
  const base={id:n.id,parent:n.parent,x:n.x,y:n.y,type:n.type};let item;
  if(n.type==="attachment"){
   if(!filename(n.name,C.attachmentFilenameMax)||!Array.isArray(n.files)||!n.files.length||n.files.length>C.attachmentFileMax)invalid();
   item={...base,name:n.name,files:n.files.map(file)};
  }else{
   if(!Array.isArray(n.messages))invalid();
   if(n.messages.length>L.maxEntries)limit();
   let avatar=null;
   if(n.avatar!==null&&n.avatar!==undefined){const e=members.get(n.avatar);if(!e||e.blob.size>R.imageMax||e.blob.size<8)invalid();avatar=take(n.avatar,e.blob.size,"image/png")}
   item={...base,...metadata(n),avatar,messages:n.messages.map(m=>{const row=message(m);return m.kind===W.kinds.file?{row:{...row,...portableFile(m)},file:take(m.member,m.size,m.mime)}:{row}})};
  }
  ids.set(item.id,item);nodes.push(item);
 }
 const roots=nodes.filter(n=>n.type==="root");if(roots.length!==1)invalid();const root=roots[0];
 for(const n of nodes){let cur=n;const seen=new Set();while(cur!==root){if(!cur||seen.has(cur.id))invalid();seen.add(cur.id);cur=ids.get(cur.parent)}}
 const links=[],pairs=new Set();
 for(const pair of data.links){if(!Array.isArray(pair)||pair.length!==2||pair[0]===pair[1]||pair.some(id=>!ids.has(id)))invalid();const key=JSON.stringify([...pair].sort());if(pairs.has(key))invalid();pairs.add(key);links.push([...pair])}
 if(members.size!==used.size)invalid();
 return {root:root.id,nodes,links};
}
export async function readMapZip(blob,{valid=()=>true}={}){
 if(blob.size>L.maxBytes)limit();
 const members=await readStoredZip(blob,{valid,maxBytes:L.maxBytes,maxEntries:L.maxEntries}),manifest=members.get("map.json");
 if(!manifest||manifest.blob.size>L.maxManifestBytes)invalid();
 const archive=validateMapManifest(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await manifest.blob.arrayBuffer())),members);
 for(const n of archive.nodes){check(valid);if(n.avatar){const bytes=new Uint8Array(await n.avatar.slice(0,8).arrayBuffer());if(![137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b))invalid()}}
 return archive;
}
// Use logical identifiers only; neither physical paths nor account/agent credentials enter the ZIP.
export async function exportMapZip(graph,{rows,openChat,readAttachment,readAvatar,valid=()=>true,progress=()=>{}}){
 if(graph.nodes.length>L.maxNodes||graph.links.length>L.maxEntries)limit();
 const ids=new Map(graph.nodes.map((n,i)=>[n.id,"n"+i])),nodes=[],entries=[],snapshots=[];let bytes=0;
 async function member(blob){
  check(valid);if(!(blob instanceof Blob))invalid();bytes+=blob.size;if(blob.size>L.maxFileBytes||bytes>L.maxBytes||entries.length+1>=L.maxEntries)limit();
  const name="data-"+String(entries.length+1).padStart(6,"0");entries.push(await zipBlobEntry(name,blob,valid));return name;
 }
 for(const n of graph.nodes){
  check(valid);const row=rows.get(n.id);if(!row)invalid();
  const base={id:ids.get(n.id),parent:n.parent?ids.get(n.parent):null,x:n.x,y:n.y,type:isAttachment(n)?"attachment":n.parent?"chat":"root"};
  if(isAttachment(n)){
   const files=[];for(const ref of attachmentFiles(n)){const m=portableFile(ref),blob=await readAttachment(n.id,ref.id);if(blob.size!==m.size)invalid();files.push({...m,member:await member(blob)})}nodes.push({...base,name:n.name,files});
  }else{
   const avatar=await readAvatar(n.id),dir=await openChat(n.id);if(row.hasAvatar&&!avatar)invalid();
   const readRows=async()=>{let folder;try{folder=await dir.getDirectoryHandle(W.entries)}catch(e){if(e.name==="NotFoundError")return [];throw e}const index=await readIndex(dir,folder,()=>{},()=>!valid(),{forceScan:true,readOnly:true});if(index.failed)invalid();return index.rows.filter(r=>!(r?.psRecord?.type==="powershell"&&Array.isArray(r.psRecord.streams)))};
   const records=await readRows(),messages=[];if(records.length>L.maxEntries)limit();
   const stamps=[];
   for(const r of records){check(valid);const m=message({...r,role:messageRole(r)});if(r.kind===W.kinds.file){const f=portableFile(r),folder=await dir.getDirectoryHandle(R.files),blob=await (await folder.getFileHandle(r.id)).getFile();if(blob.size!==f.size)invalid();stamps.push({folder,id:r.id,size:blob.size,lastModified:blob.lastModified});messages.push({...m,...f,member:await member(blob)})}else messages.push(m)}
   snapshots.push(async()=>{if(JSON.stringify(await readRows())!==JSON.stringify(records))throw Error("studyConflict");for(const s of stamps){check(valid);const f=await (await s.folder.getFileHandle(s.id)).getFile();if(f.size!==s.size||f.lastModified!==s.lastModified)throw Error("studyConflict")}});
   nodes.push({...base,...metadata(row),avatar:avatar?await member(new Blob([avatar],{type:"image/png"})):null,messages});
  }
  progress(nodes.length,graph.nodes.length);
 }
 for(const verify of snapshots){check(valid);await verify()}
 const data={schema:"cluster-note-map",version:1,nodes,links:graph.links.map(([a,b])=>[ids.get(a),ids.get(b)])};
 const manifest=new Blob([JSON.stringify(data)],{type:"application/json"});if(manifest.size>L.maxManifestBytes||manifest.size+bytes>L.maxBytes)limit();
 const first=await zipBlobEntry("map.json",manifest,valid);validateMapManifest(data,new Map([first,...entries].map(e=>[e.name,e])));
 return makeZip([first,...entries],L);
}
// Keep relative geometry; translate the whole imported subtree to the right of existing nodes.
export function subtreePlacement(graph,archive){
 const root=graph.nodes.find(n=>n.parent===null),source=archive.nodes.find(n=>n.id===archive.root);if(!root||!source)invalid();
 const right=graph.nodes.reduce((x,n)=>Math.max(x,n.x+(isAttachment(n)?C.attachmentWidth:C.width)/2),-Infinity);
 const left=archive.nodes.reduce((x,n)=>Math.min(x,n.x-(n.type==="attachment"?C.attachmentWidth:C.width)/2),Infinity);
 const dx=right+C.gapX-left,dy=root.y+C.gapY-source.y;
 const out=new Map(archive.nodes.map(n=>[n.id,{x:n.x+dx,y:n.y+dy}]));
 if([...out.values()].some(n=>!coord(n.x)||!coord(n.y)))limit();
 return out;
}
export async function writeImportedChat(dir,messages,valid){
 const entries=await dir.getDirectoryHandle(W.entries,{create:true}),files=await dir.getDirectoryHandle(R.files,{create:true});
 for(const {row,file} of messages){check(valid);const id=crypto.randomUUID();if(file)await writeStorageFile(files,id,file);await writeStorageFile(entries,id+".json",JSON.stringify({...row,id,schema:W.schema}))}
}
