import {plain,revision} from "./contract.js";
export const CHUNK_BYTES=256*1024,MAX_FILE_BYTES=64*1024*1024;
export const isHash=v=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
export function validFile(v){return plain(v)&&revision(v.revision)&&v.revision>0&&Number.isSafeInteger(v.bytes)&&v.bytes>=0&&v.bytes<=MAX_FILE_BYTES&&v.count===Math.ceil(v.bytes/CHUNK_BYTES)&&isHash(v.hash)&&typeof v.mime==="string"&&v.mime.length<=255&&Number.isSafeInteger(v.modified)&&v.modified>=0}
export async function sha256(blob){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("")}
export async function encodeChunk(blob){const a=new Uint8Array(await blob.arrayBuffer());let s="";for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)}
export function decodeChunk(s){if(typeof s!=="string"||s.length>Math.ceil(CHUNK_BYTES/3)*4)throw Error("invalid_chunk");return new Blob([Uint8Array.from(atob(s),c=>c.charCodeAt(0))])}
