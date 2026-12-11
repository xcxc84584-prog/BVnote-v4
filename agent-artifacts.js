import {CORE} from "./linkcore.js?v=0128";
import {agentError} from "./agent-channel.js?v=0128";
import {officeMime,officePackage} from "./agent-office.js?v=0128";
const C=CORE.agentAPI.ai,enc=new TextEncoder();
const textMimes=Object.freeze({txt:"text/plain",md:"text/markdown",csv:"text/csv",json:"application/json",xml:"application/xml",html:"text/html",css:"text/css",js:"text/javascript",ts:"text/plain",py:"text/x-python",c:"text/x-c",cpp:"text/x-c++",cc:"text/x-c++",cxx:"text/x-c++",h:"text/x-c",hpp:"text/x-c++",java:"text/plain",rs:"text/plain",go:"text/plain",sql:"text/plain",log:"text/plain",yaml:"text/plain",yml:"text/plain",sh:"text/plain",ps1:"text/plain"});
const ext=name=>name.split(".").at(-1).toLowerCase();
export function safeFilename(name){
 if(typeof name!=="string"||!name.trim()||name!==name.trim()||enc.encode(name).length>C.fileNameBytes||/[\\/:*?"<>|\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name)||name==="."||name===".."||/[. ]$/.test(name)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))throw agentError("invalid_filename");return name;
}
function textBytes(value,limits=C){if(typeof value!=="string"||value.length>limits.artifactChars)throw agentError("artifact_text_limit");const b=enc.encode(value);if(b.length>limits.artifactBytes)throw agentError("artifact_size_limit");return b}
const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let k=0;k<8;k++)i=i&1?0xedb88320^(i>>>1):i>>>1;return i>>>0});
function updateCrc(c,bytes){for(const x of bytes)c=crcTable[(c^x)&255]^(c>>>8);return c}
export function crc32(bytes){return (updateCrc(0xffffffff,bytes)^0xffffffff)>>>0}
export async function zipBlobEntry(name,blob,valid,onBytes=()=>{}){
 const reader=blob.stream().getReader();let crc=0xffffffff;
 try{
  while(valid()){
   const {done,value}=await reader.read();
   if(done)return {name,blob,crc:(crc^0xffffffff)>>>0};
   crc=updateCrc(crc,value);onBytes(value.byteLength);
  }
  throw Error("archive_cancelled");
 }finally{await reader.cancel();reader.releaseLock()}
}
function block(n){const b=new Uint8Array(n);return {b,v:new DataView(b.buffer)}}
function u16(v,i,x){v.setUint16(i,x,true)}function u32(v,i,x){v.setUint32(i,x,true)}
export const classicZipLimits=Object.freeze({maxEntries:0xfffe,maxBytes:0xfffffffe});
export function makeZip(entries,{office=false,maxEntries=office?C.zipReadEntries:C.zipEntries,limits=C,maxBytes=limits.artifactBytes}={}){
 maxEntries=Math.min(maxEntries,classicZipLimits.maxEntries);maxBytes=Math.min(maxBytes,classicZipLimits.maxBytes);if(!Array.isArray(entries)||!entries.length||entries.length>maxEntries)throw agentError("archive_limit");
 const chunks=[],central=[],seen=new Set();let offset=0,dirSize=0;
 for(const entry of entries){const name=office?entry.name:safeFilename(entry.name);if(office&&(typeof name!=="string"||!name.split("/").every(x=>x&&x!=="."&&x!==".."&&/^[A-Za-z0-9_.\[\]-]+$/.test(x))))throw agentError("invalid_filename");const key=name.normalize("NFC").toLowerCase();if(seen.has(key))throw agentError("duplicate_filename");seen.add(key);const n=enc.encode(name),data=entry.blob??(entry.bytes instanceof Uint8Array?entry.bytes:textBytes(entry.content,limits)),size=entry.blob?data.size:data.length,crc=entry.blob?entry.crc:crc32(data);if(offset+size+dirSize+n.length*2+98>maxBytes)throw agentError("artifact_size_limit");
 const h=block(30);u32(h.v,0,0x04034b50);u16(h.v,4,20);u16(h.v,6,0x800);u16(h.v,12,33);u32(h.v,14,crc);u32(h.v,18,size);u32(h.v,22,size);u16(h.v,26,n.length);
 const d=block(46);u32(d.v,0,0x02014b50);u16(d.v,4,20);u16(d.v,6,20);u16(d.v,8,0x800);u16(d.v,14,33);u32(d.v,16,crc);u32(d.v,20,size);u32(d.v,24,size);u16(d.v,28,n.length);u32(d.v,42,offset);
 chunks.push(h.b,n,data);central.push(d.b,n);offset+=h.b.length+n.length+size;dirSize+=d.b.length+n.length;
 }
 const end=block(22);u32(end.v,0,0x06054b50);u16(end.v,8,entries.length);u16(end.v,10,entries.length);u32(end.v,12,dirSize);u32(end.v,16,offset);
 return new Blob([...chunks,...central,end.b],{type:"application/zip"});
}
// Store-only archive generation; read only metadata / selected text, never unpack onto disk.
export async function inspectZip(blob,{member,offset=0,filter,limits=C}={}){
 if(blob.size>limits.documentReadBytes)throw agentError("attachment_too_large");const b=new Uint8Array(await blob.arrayBuffer()),v=new DataView(b.buffer);let end=-1;
 for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===b.length){end=i;break}
 if(end<0||v.getUint16(end+4,true)||v.getUint16(end+6,true)||v.getUint16(end+8,true)!==v.getUint16(end+10,true))throw agentError("invalid_archive");
 const count=v.getUint16(end+10,true),size=v.getUint32(end+12,true),start=v.getUint32(end+16,true);if(count>limits.zipReadEntries||start+size>end)throw agentError("archive_limit");
 const rows=[];let p=start;const dec=new TextDecoder("utf-8",{fatal:true});
 for(let i=0;i<count;i++){if(p+46>start+size||v.getUint32(p,true)!==0x02014b50)throw agentError("invalid_archive");const flags=v.getUint16(p+8,true),method=v.getUint16(p+10,true),crc=v.getUint32(p+16,true),packed=v.getUint32(p+20,true),bytes=v.getUint32(p+24,true),n=v.getUint16(p+28,true),x=v.getUint16(p+30,true),c=v.getUint16(p+32,true),local=v.getUint32(p+42,true);if(p+46+n+x+c>start+size)throw agentError("invalid_archive");let name;try{name=dec.decode(b.subarray(p+46,p+46+n))}catch{throw agentError("unsupported_archive_encoding")}rows.push({name,bytes,packed,method,flags,crc,local});p+=46+n+x+c}
 if(p!==start+size)throw agentError("invalid_archive");
 if(member===undefined){const selected=typeof filter==="function"?rows.filter(r=>filter(r.name)):rows;return {items:selected.slice(offset,offset+C.searchPage).map(({name,bytes})=>({name,bytes})),next:offset+C.searchPage<selected.length?offset+C.searchPage:null}}
 const matches=rows.filter(r=>r.name===member);if(matches.length!==1)throw agentError("archive_member_not_found");const r=matches[0];if(r.flags&1||!Object.hasOwn(textMimes,ext(r.name))||r.bytes>limits.documentReadBytes||![0,8].includes(r.method))throw agentError("unsupported_archive_member");
 const l=r.local;if(l+30>start||v.getUint32(l,true)!==0x04034b50||v.getUint16(l+8,true)!==r.method||(v.getUint16(l+6,true)&1))throw agentError("invalid_archive");const from=l+30+v.getUint16(l+26,true)+v.getUint16(l+28,true);if(from+r.packed>start)throw agentError("invalid_archive");let data=b.subarray(from,from+r.packed);
 if(r.method===8){if(typeof DecompressionStream!=="function")throw agentError("unsupported_archive_member");let reader;try{reader=new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();let parts=[],total=0;for(;;){const q=await reader.read();if(q.done)break;total+=q.value.length;if(total>r.bytes||total>limits.documentReadBytes)throw agentError("archive_limit");parts.push(q.value)}data=new Uint8Array(total);let at=0;for(const q of parts){data.set(q,at);at+=q.length}}catch(e){try{await reader?.cancel()}catch{}throw e?.code?e:agentError("invalid_archive")}}
 if(data.length!==r.bytes||crc32(data)!==r.crc)throw agentError("invalid_archive");const text=new TextDecoder().decode(data),part=text.slice(offset,offset+C.toolResultChars/2);return {name:r.name,text:part,next:offset+part.length<text.length?offset+part.length:null};
}
// Assemble real PDF image pages with byte-accurate xref. Browser canvas handles CJK and other device fonts.
export function imagePdf(pages,limits=C){
 if(!pages.length||pages.length>limits.pdfPages)throw agentError("pdf_page_limit");const parts=[],offsets=[0];let pos=0;const add=x=>{const b=typeof x==="string"?enc.encode(x):x;parts.push(b);pos+=b.length};
 const obj=(id,body,stream)=>{offsets[id]=pos;add(id+" 0 obj\n"+body);if(stream!==undefined){add("\nstream\n");add(stream);add("\nendstream")}add("\nendobj\n")};
 add("%PDF-1.4\n");obj(1,"<< /Type /Catalog /Pages 2 0 R >>");obj(2,"<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");
 for(const [i,page] of pages.entries()){const id=3+i*3,stream=enc.encode("q 595 0 0 842 0 0 cm /Im0 Do Q");obj(id,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 "+(id+1)+" 0 R >> >> /Contents "+(id+2)+" 0 R >>");obj(id+1,"<< /Type /XObject /Subtype /Image /Width "+page.width+" /Height "+page.height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+page.bytes.length+" >>",page.bytes);obj(id+2,"<< /Length "+stream.length+" >>",stream);if(pos>limits.artifactBytes)throw agentError("artifact_size_limit")}
 const xref=pos;add("xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");if(pos>limits.artifactBytes)throw agentError("artifact_size_limit");return new Blob(parts,{type:"application/pdf"})
}
export async function browserPdf(content,doc=document,limits=C){
 textBytes(content,limits);const canvas=doc.createElement("canvas");canvas.width=C.pdfWidth;canvas.height=C.pdfHeight;const ctx=canvas.getContext("2d");if(!ctx)throw agentError("pdf_unavailable");
 const margin=C.pdfMargin,lineHeight=C.pdfLineHeight,pages=[];let y=margin,total=0;const setup=()=>{ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle="#111";ctx.font=C.pdfFontPx+"px sans-serif";ctx.textBaseline="top";y=margin};setup();
 async function flush(){if(pages.length>=limits.pdfPages)throw agentError("pdf_page_limit");const img=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",C.pdfQuality));if(!img)throw agentError("pdf_unavailable");total+=img.size;if(total>limits.artifactBytes)throw agentError("artifact_size_limit");pages.push({width:canvas.width,height:canvas.height,bytes:new Uint8Array(await img.arrayBuffer())});setup()}
 async function line(s){if(y+lineHeight>canvas.height-margin)await flush();ctx.fillText(s,margin,y);y+=lineHeight}
 try{for(const raw of content.replace(/\r\n?/g,"\n").split("\n")){let s="";for(const ch of raw.replace(/\t/g,"    ")){if(s&&ctx.measureText(s+ch).width>canvas.width-2*margin){await line(s);s=""}s+=ch}await line(s)}await flush();return imagePdf(pages,limits)}finally{canvas.width=canvas.height=1}
}

export function imageSpec(content,limits=C){
 textBytes(content,limits);let v;try{v=JSON.parse(content)}catch{throw agentError("invalid_image_spec")}
 const fail=()=>{throw agentError("invalid_image_spec")},color=x=>typeof x==="string"&&/^#[0-9a-f]{6}$/i.test(x),n=x=>Number.isFinite(x)&&Math.abs(x)<=C.imageMaxDimension*2,positive=x=>n(x)&&x>0;
 if(!v||!Number.isInteger(v.width)||!Number.isInteger(v.height)||v.width<1||v.height<1||v.width>C.imageMaxDimension||v.height>C.imageMaxDimension||!color(v.background)||!Array.isArray(v.shapes)||v.shapes.length>limits.imageMaxShapes)fail();
 for(const s of v.shapes){if(!s||!n(s.x)||!n(s.y)||!color(s.color))fail();if(s.type==="rect"){if(!positive(s.width)||!positive(s.height))fail()}else if(s.type==="circle"){if(!positive(s.radius))fail()}else if(s.type==="line"){if(!n(s.x2)||!n(s.y2)||!positive(s.width))fail()}else if(s.type==="text"){if(typeof s.text!=="string"||s.text.length>limits.imageMaxTextChars||!positive(s.size))fail()}else fail()}
 return v;
}
export async function browserImage(content,mime,doc=globalThis.document,limits=C){
 const v=imageSpec(content,limits);if(!doc||!["image/jpeg","image/png"].includes(mime))throw agentError("image_unavailable");const canvas=doc.createElement("canvas");canvas.width=v.width;canvas.height=v.height;const ctx=canvas.getContext("2d");if(!ctx)throw agentError("image_unavailable");
 try{ctx.fillStyle=v.background;ctx.fillRect(0,0,v.width,v.height);for(const s of v.shapes){ctx.fillStyle=ctx.strokeStyle=s.color;if(s.type==="rect")ctx.fillRect(s.x,s.y,s.width,s.height);else if(s.type==="circle"){ctx.beginPath();ctx.arc(s.x,s.y,s.radius,0,Math.PI*2);ctx.fill()}else if(s.type==="line"){ctx.beginPath();ctx.lineWidth=s.width;ctx.moveTo(s.x,s.y);ctx.lineTo(s.x2,s.y2);ctx.stroke()}else{ctx.font=s.size+"px sans-serif";ctx.textBaseline="top";ctx.fillText(s.text,s.x,s.y)}}const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,C.pdfQuality));if(!blob||blob.type!==mime)throw agentError("image_unavailable");return blob}finally{canvas.width=canvas.height=1}
}

export async function makeArtifact(args,{pdf,image,readSource,limits=C}={}){
 const name=safeFilename(args.name),format=ext(name);let blob;
 if(format==="pdf"){if(args.entries!==undefined)throw agentError("invalid_argument");textBytes(args.content,limits);blob=await (pdf??(content=>browserPdf(content,document,limits)))(args.content)}
 else if(format==="zip"){if(args.content!==undefined)throw agentError("invalid_argument");if(!Array.isArray(args.entries)||args.entries.length>limits.zipEntries)throw agentError("archive_limit");let used=0;const entries=[];for(const e of args.entries){if(!e||typeof e!=="object"||Object.keys(e).some(k=>!["name","content","source_id"].includes(k)))throw agentError("invalid_argument");const entryName=safeFilename(e.name);let bytes;if(e.source_id!==undefined){if(e.content!==undefined||typeof e.source_id!=="string"||!readSource)throw agentError("invalid_argument");const b=await readSource(e.source_id,limits.artifactBytes-used);bytes=new Uint8Array(await b.arrayBuffer())}else bytes=textBytes(e.content,limits);used+=bytes.length;if(used>limits.artifactBytes)throw agentError("artifact_size_limit");entries.push({name:entryName,bytes})}blob=makeZip(entries,{maxEntries:limits.zipEntries,maxBytes:limits.artifactBytes,limits})}
 else if(["jpg","jpeg","png"].includes(format)){if(args.entries!==undefined)throw agentError("invalid_argument");imageSpec(args.content,limits);const mime=format==="png"?"image/png":"image/jpeg";blob=await (image??((content,mime)=>browserImage(content,mime,globalThis.document,limits)))(args.content,mime);if(blob?.type!==mime)throw agentError("image_unavailable")}
 else if(Object.hasOwn(officeMime,format)){if(args.entries!==undefined)throw agentError("invalid_argument");textBytes(args.content,limits);const pack=makeZip(officePackage(format,args.content,limits),{office:true,maxEntries:limits.zipReadEntries,maxBytes:limits.artifactBytes,limits});blob=new Blob([pack],{type:officeMime[format]})}
 else{if(args.entries!==undefined)throw agentError("invalid_argument");if(!Object.hasOwn(textMimes,format))throw agentError("unsupported_artifact");blob=new Blob([textBytes(args.content,limits)],{type:textMimes[format]})}
 if(!(blob instanceof Blob)||blob.size>limits.artifactBytes)throw agentError("artifact_size_limit");return {name,blob}
}
export function supportedText(name){return Object.hasOwn(textMimes,ext(name||""))}
