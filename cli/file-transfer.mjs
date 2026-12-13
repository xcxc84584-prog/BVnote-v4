import {createHash} from "node:crypto";
import {open,mkdtemp,link,rm} from "node:fs/promises";
import {dirname,resolve,join} from "node:path";
import {transferMetrics} from "./mcp-performance.mjs";
import {TRANSFER_PROFILE as P} from "../remote-agent-protocol.js";
export const fileTransferConfig=Object.freeze({maxParallel:P.parallel,maxReadChunk:P.fsBytes,maxRetries:1});
export const sourceFingerprint=s=>[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(":");
const digest=b=>createHash("sha256").update(b).digest("hex");
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const decode=s=>{if(typeof s!=="string"||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s))throw Error("invalid_content");return Buffer.from(s,"base64")};
export async function uploadChunk({call,scope,session,offset,bytes,total,sha256}){
 const request={...scope,session,offset,content:bytes.toString("base64"),sha256:digest(bytes)};
 const validate=v=>{if(v.total!==total||v.sha256&&v.sha256!==sha256||v.nextOffset!==offset+bytes.length)throw Error("invalid_offset");return v};
 try{return {value:validate(await call("repo_upload_chunk",request)),recovered:false}}
 catch(original){
  // An acknowledgement can be lost after commit. Query the original session, never create a new one.
  let v;try{v=await call("repo_upload_status",{...scope,session})}catch{throw original}
  if(v.total!==total||v.sha256!==sha256)throw original;
  if(v.nextOffset===offset+bytes.length)return {value:validate(v),recovered:true};
  // Only retry an exact, verified uncommitted range. The server also checks the current offset.
  if(v.nextOffset===offset)return {value:validate(await call("repo_upload_chunk",request)),recovered:true};
  throw original;
 }
}
export async function downloadFile({file,parallel=fileTransferConfig.maxParallel,length,read,maxBytes}){
 if(typeof file!=="string"||!file||!integer(parallel,1,fileTransferConfig.maxParallel)||!integer(length,1,fileTransferConfig.maxReadChunk)||!integer(maxBytes,0,Number.MAX_SAFE_INTEGER))throw Error("invalid_download");
 const target=resolve(file),started=performance.now(),first=await read(0,length);
 const size=first.size,version=first.version;
 if(!integer(size,0,maxBytes)||!["string","number"].includes(typeof version)||String(version)==="")throw Error("version_unavailable_or_size_limit");
 function verify(v,offset,wanted){
  if(v.size!==size||v.version!==version||v.offset!==offset)throw Error("version_or_offset_conflict");
  const b=decode(v.contentBase64??v.content);
  if(b.length!==wanted||v.next!==(offset+wanted<size?offset+wanted:null))throw Error("incomplete_chunk");
  return b;
 }
 const initial=verify(first,0,Math.min(size,length)),dir=await mkdtemp(join(dirname(target),".cluster-download-")),temp=join(dir,"payload");
 let h;
 try{
  h=await open(temp,"wx",0o600);const hash=createHash("sha256");
  async function append(b,offset){let pos=0;while(pos<b.length){const {bytesWritten}=await h.write(b,pos,b.length-pos,offset+pos);if(!bytesWritten)throw Error("write_failed");pos+=bytesWritten}hash.update(b)}
  await append(initial,0);let offset=initial.length;
  while(offset<size){
   const offsets=[];for(let i=0;i<parallel&&offset+i*length<size;i++)offsets.push(offset+i*length);
   const results=await Promise.allSettled(offsets.map(async at=>{const wanted=Math.min(length,size-at);return verify(await read(at,wanted),at,wanted)}));
   const failure=results.find(v=>v.status==="rejected");if(failure)throw failure.reason;
   for(let i=0;i<results.length;i++){await append(results[i].value,offsets[i]);offset+=results[i].value.length}
  }
  await h.sync();await h.close();h=null;
  // Publish only a complete file. A concurrent destination creator must never be overwritten.
  await link(temp,target);
  return {...transferMetrics(size,performance.now()-started),parallel,version,sha256:hash.digest("hex"),versionVerified:true};
 }finally{await h?.close().catch(()=>{});await rm(dir,{recursive:true,force:true}).catch(()=>{})}
}
