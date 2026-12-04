import {CORE} from "./linkcore.js?v=0083";
const C=CORE.workspace;
export const compareEntries=(a,b)=>String(a.createdAt??"").localeCompare(String(b.createdAt??""))||String(a.id??"").localeCompare(String(b.id??""));
export const validEntry=(r,name)=>r&&r.schema===C.schema&&typeof r.id==="string"&&/^[a-f0-9-]{36}$/.test(r.id)&&r.id+".json"===name&&Object.values(C.kinds).includes(r.kind)&&typeof r.createdAt==="string"&&Number.isFinite(Date.parse(r.createdAt))&&(r.kind===C.kinds.text?typeof r.text==="string":typeof r.name==="string"&&typeof r.mime==="string"&&Number.isFinite(r.size)&&r.size>=0);
async function write(dir,name,value){const w=await (await dir.getFileHandle(name,{create:true})).createWritable();try{await w.write(value);await w.close()}catch(e){try{await w.abort()}catch{}throw e}}
async function read(dir,name){return JSON.parse(await (await (await dir.getFileHandle(name)).getFile()).text())}
export async function markDirty(base){await write(base,C.indexDirty,"1")}
async function remove(base,name){try{await base.removeEntry(name)}catch(e){if(e.name!=="NotFoundError")throw e}}
export async function checkpoint(base,rows){await write(base,C.indexFile,JSON.stringify({schema:C.indexSchema,rows}));await remove(base,C.indexDelta);await remove(base,C.indexDirty);return {delta:new Map()}}
export async function commitDelta(base,state,changes,rows){if(!state)return checkpoint(base,rows);const delta=new Map(state.delta);for(const [id,r] of changes)delta.set(id,r);if(delta.size>=C.indexCompactCount)return checkpoint(base,rows);await write(base,C.indexDelta,JSON.stringify({schema:C.indexSchema,changes:[...delta]}));await remove(base,C.indexDirty);return {delta}}

export async function readIndex(base,entries,onProgress=()=>{},cancel=()=>false,{forceScan=false,readOnly=false}={}){
 let dirty=true;try{await base.getFileHandle(C.indexDirty)}catch(e){if(e.name==="NotFoundError")dirty=false}
 if(!dirty&&!forceScan){try{const v=await read(base,C.indexFile);if(v.schema===C.indexSchema&&Array.isArray(v.rows)&&v.rows.every(r=>validEntry(r,r.id+".json"))&&new Set(v.rows.map(r=>r.id)).size===v.rows.length){let delta=new Map();try{const d=await read(base,C.indexDelta);if(d.schema!==C.indexSchema||!Array.isArray(d.changes))throw Error("delta");for(const [id,r] of d.changes){if(typeof id!=="string"||! /^[a-f0-9-]{36}$/.test(id)||r!==null&&!validEntry(r,id+".json"))throw Error("delta");delta.set(id,r)}}catch(e){if(e.name!=="NotFoundError")throw e}const map=new Map(v.rows.map(r=>[r.id,r]));for(const [id,r] of delta)r===null?map.delete(id):map.set(id,r);return {rows:[...map.values()].sort(compareEntries),failed:0,hit:true,state:{delta}}}}catch{}}
 const rows=[],pending=[];let failed=0;
 async function flush(){const results=await Promise.allSettled(pending.splice(0).map(async([name,h])=>{const r=JSON.parse(await (await h.getFile()).text());if(!validEntry(r,name))throw Error("invalid");return r}));for(const r of results){if(r.status==="fulfilled")rows.push(r.value);else failed++}onProgress(rows.length)}
 for await(const [name,h] of entries.entries()){if(cancel())throw Error("stale");if(h.kind!=="file"||!name.endsWith(".json"))continue;pending.push([name,h]);if(pending.length>=C.loadConcurrency)await flush()}if(pending.length)await flush();if(cancel())throw Error("stale");rows.sort(compareEntries);let state=null;if(!failed&&!readOnly){try{await markDirty(base);state=await checkpoint(base,rows)}catch{}}return {rows,failed,hit:false,state}
}
