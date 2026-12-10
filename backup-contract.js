import {CORE} from "./linkcore.js?v=0125";
export const B=CORE.storage.backup;
export const hashOK=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export const uuidOK=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
const segment=s=>s.length>0&&s.length<=255&&s!=="."&&s!==".."&&!/[\\\\/\u0000-\u001f\u007f<>:"|?*]/u.test(s)&&!/[. ]$/.test(s)&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s);
export const pathOK=p=>typeof p==="string"&&new TextEncoder().encode(p).length<=B.maxPath&&p.split("/").length<=B.maxDepth&&p.split("/").every(segment);
export function entryOK(r){return !!r&&pathOK(r.path)&&["file","directory"].includes(r.kind)&&Number.isSafeInteger(r.size)&&r.size>=0&&r.size<=B.maxFileBytes&&Array.isArray(r.hashes)&&r.hashes.length===Math.ceil(r.size/B.chunkBytes)&&r.hashes.every(hashOK)&&(r.kind==="file"||r.size===0)}
export function validateManifest(rows){const map=new Map(),seen=new Set();let size=0;if(rows.length>B.maxEntries)throw Error("backup_limit");for(const r of rows){if(!entryOK(r))throw Error("invalid_entry");const key=r.path.normalize("NFC").toLowerCase();if(seen.has(key))throw Error("path_collision");seen.add(key);map.set(r.path,r);size+=r.size}if(size>B.maxBytes)throw Error("backup_limit");for(const r of rows){const i=r.path.lastIndexOf("/");if(i>=0&&map.get(r.path.slice(0,i))?.kind!=="directory")throw Error("invalid_parent")}return map}
export function sameEntry(a,b){return !!a&&!!b&&a.kind===b.kind&&a.size===b.size&&a.hashes.length===b.hashes.length&&a.hashes.every((h,i)=>h===b.hashes[i])}
export function difference(source,target){return {upsert:[...source.values()].filter(r=>!sameEntry(r,target.get(r.path))),remove:[...target.values()].filter(r=>!source.has(r.path)||source.get(r.path).kind!==r.kind).sort((a,b)=>b.path.split("/").length-a.path.split("/").length)}}
export async function hashBytes(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("")}
export function encodeBytes(bytes){let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)}
export function decodeBytes(s){return Uint8Array.from(atob(s),x=>x.charCodeAt(0))}

// Copy preserves every destination-only path, including empty directories. A type
// conflict cannot be resolved without deletion; reject before any publication.
export function updatePlan(source,target,policy="difference"){if(policy==="difference")return {...difference(source,target),expected:source};if(policy!=="incremental")throw Error("invalid_update_mode");const expected=new Map(target);for(const row of source.values()){const old=target.get(row.path);if(old&&old.kind!==row.kind)throw Error("incremental_conflict");expected.set(row.path,row)}try{validateManifest([...expected.values()])}catch(e){if(["path_collision","invalid_parent"].includes(e.message))throw Error("incremental_conflict");throw e}return {upsert:[...source.values()].filter(r=>!sameEntry(r,target.get(r.path))),remove:[],expected}}
