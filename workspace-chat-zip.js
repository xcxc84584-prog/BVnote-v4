import {CORE} from "./linkcore.js?v=0156";
import {classicZipLimits,safeFilename,zipBlobEntry} from "./agent-artifacts.js?v=0156";
import {messageRole,messageRoles} from "./message-role.js?v=0156";
const C=CORE.workspace, K=C.kinds;
const invalid=()=>{throw Error("invalid_chat_zip")};
const read=async(blob,start,end)=>new DataView(await blob.slice(start,end).arrayBuffer());
const decoder=new TextDecoder("utf-8",{fatal:true});
// Accept the store-only ZIP format produced by the chat exporter. Never extract paths.
export async function readStoredZip(blob,{valid=()=>true,maxBytes=classicZipLimits.maxBytes,maxEntries=classicZipLimits.maxEntries}={}){
 const check=()=>{if(!valid())throw Error("archive_cancelled")};
 if(!(blob instanceof Blob)||blob.size<22||blob.size>Math.min(maxBytes,classicZipLimits.maxBytes))invalid();
 const tail=await read(blob,Math.max(0,blob.size-65557),blob.size);let end=-1;
 for(let i=tail.byteLength-22;i>=0;i--)if(tail.getUint32(i,true)===0x06054b50&&i+22+tail.getUint16(i+20,true)===tail.byteLength){end=i;break}
 if(end<0||tail.getUint16(end+4,true)||tail.getUint16(end+6,true))invalid();
 const count=tail.getUint16(end+10,true),size=tail.getUint32(end+12,true),start=tail.getUint32(end+16,true);
 if(!count||count>Math.min(maxEntries,classicZipLimits.maxEntries)||count!==tail.getUint16(end+8,true)||start+size!==blob.size-tail.byteLength+end)invalid();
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
export async function readChatZip(blob,{valid=()=>true}={}){
 const check=()=>{if(!valid())throw Error("archive_cancelled")};
 const members=await readStoredZip(blob,{valid});
 const manifest=members.get("chat.json");if(!manifest||manifest.blob.size>CORE.agentAPI.ai.documentReadBytes)invalid();
 const data=JSON.parse(decoder.decode(await manifest.blob.arrayBuffer()));
 if(!data||typeof data.chat!=="string"||!Array.isArray(data.messages))invalid();
 const used=new Set(["chat.json"]),ids=new Set(),result=[];
 for(const r of data.messages){
  check();if(!r||r.schema!==C.schema||typeof r.id!=="string"||ids.has(r.id)||!Number.isFinite(Date.parse(r.createdAt))||![K.text,K.file].includes(r.kind))invalid();ids.add(r.id);
  const role=messageRole(r),row={kind:r.kind,role,createdAt:new Date(r.createdAt).toISOString(),pinned:r.pinned===true};
  if(role===messageRoles.agent&&typeof r.agentName==="string")row.agentName=r.agentName;
  if(r.kind===K.text){if(typeof r.text!=="string")invalid();row.text=r.text;result.push({row});continue}
  if(typeof r.name!=="string"||!r.name||typeof r.mime!=="string"||!Number.isSafeInteger(r.size)||r.size<0||typeof r.archiveName!=="string"||used.has(r.archiveName))invalid();
  const attachment=members.get(r.archiveName);if(!attachment||attachment.blob.size!==r.size)invalid();used.add(r.archiveName);
  Object.assign(row,{name:r.name,mime:r.mime,size:r.size});result.push({row,file:attachment.blob.slice(0,r.size,r.mime)});
 }
 if(used.size!==members.size)invalid();
 return result;
}
