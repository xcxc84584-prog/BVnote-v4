import {storageDescriptor,storageIdentity,registerStorageRoot} from "./storage-provider.js?v=0078";
import {CORE} from "./linkcore.js?v=0078";
function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open(CORE.storage.db,1);r.onupgradeneeded=()=>r.result.createObjectStore(CORE.storage.store);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function transaction(mode,fn){const d=await db();try{return await new Promise((resolve,reject)=>{const tx=d.transaction(CORE.storage.store,mode),r=fn(tx.objectStore(CORE.storage.store));tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}finally{d.close()}}
export const savedRoot=sub=>transaction("readonly",s=>s.get(sub));
export async function bindRoot(handle,sub,create,{persist=true}={}){await ensureWritePermission(handle);let f;try{f=await handle.getFileHandle(CORE.storage.manifest)}catch(e){if(e.name!=="NotFoundError"||!create)throw e}if(f){const m=JSON.parse(await (await f.getFile()).text());if(m.owner!==sub||m.schema!==CORE.schema)throw new Error("mismatch")}else{f=await handle.getFileHandle(CORE.storage.manifest,{create:true});const w=await f.createWritable();await w.write(JSON.stringify({owner:sub,schema:CORE.schema},null,2));await w.close()}if(persist)await transaction("readwrite",s=>s.put(handle,sub));return handle}
export async function chooseRoot(){if(!window.showDirectoryPicker)throw new Error("unsupported");return window.showDirectoryPicker({mode:"readwrite"})}
export const pendingRoot=()=>transaction("readonly",s=>s.get(CORE.storage.pendingKey));
export const savePendingRoot=handle=>transaction("readwrite",s=>s.put(handle,CORE.storage.pendingKey));
export const clearPendingRoot=()=>transaction("readwrite",s=>s.delete(CORE.storage.pendingKey));
export async function ensureWritePermission(handle){if(await handle.queryPermission({mode:"readwrite"})!=="granted"){if(await handle.requestPermission({mode:"readwrite"})!=="granted")throw new DOMException("Permission denied","NotAllowedError")}return handle}
export async function probeManagement(handle,{compact=false}={}){const result={create:false,read:false,update:false,deleteFile:false,deleteDirectory:false,errors:[]};const name="probe_"+crypto.randomUUID();let base=null,dir=null;let stage="create",step="mkdir";try{base=await handle.getDirectoryHandle(CORE.repositories.directory,{create:true});dir=await base.getDirectoryHandle(name,{create:true});let sub;if(!compact){sub=await dir.getDirectoryHandle("files",{create:true});step="nested_create";const nested=await sub.getFileHandle("test.txt",{create:true});step="nested_open";const nw=await nested.createWritable();await nw.write("test");step="nested_commit";await nw.close()}step="file_create";const f=await dir.getFileHandle("probe.txt",{create:true});step="file_open";let w=await f.createWritable();await w.write("1");step="file_commit";await w.close();result.create=true;stage="read";step="read_content";if(await (await f.getFile()).text()!=="1")throw Error("Probe read");result.read=true;stage="update";step="update_content";w=await f.createWritable();await w.write("2");await w.close();if(await (await f.getFile()).text()!=="2")throw Error("Probe update");result.update=true;stage="deleteFile";step="delete_file";await dir.removeEntry("probe.txt");result.deleteFile=true;stage="deleteDirectory";step="delete_directory";if(base.supportsRecursiveTrash===true)await base.removeEntry(name,{recursive:true});else{await sub.removeEntry("test.txt");await dir.removeEntry("files");await base.removeEntry(name)}result.deleteDirectory=true}catch(e){result.errors.push({stage,step,code:e.name||"UnknownError",reason:typeof e.message==="string"&&/^[a-z_]{1,64}$/.test(e.message)?e.message:"operation_failed"});if(dir){try{await base.removeEntry(name,{recursive:true})}catch{}}}return result}

const S=CORE.storageProvider;
const selectionKey=owner=>JSON.stringify([CORE.storage.store,S.descriptorSchema,owner]);
const localKey=owner=>JSON.stringify([selectionKey(owner),S.providers.local]);
export async function savedStorageSelection(owner){const d=await transaction("readonly",s=>s.get(selectionKey(owner)));if(!d||d.owner!==owner)return null;try{storageIdentity(d);return d}catch{return null}}
export async function prepareStorageSelection(root,owner,descriptor){
 let d=descriptor;
 if(!d){const saved=await transaction("readonly",s=>s.get(localKey(owner)));const previous=Array.isArray(saved)?saved:saved?[saved]:[];let match=null;for(const candidate of previous){try{if(await root.isSameEntry(candidate.handle)){match=candidate;break}}catch{}}d=storageDescriptor({provider:S.providers.local,owner,rootId:match?.rootId||crypto.randomUUID()})}
 if(d.owner!==owner)throw Error("mismatch");storageIdentity(d);registerStorageRoot(root,d);return d
}

export async function rememberStorageSelection(root,owner,descriptor){const d=await prepareStorageSelection(root,owner,descriptor);const saved=d.provider===S.providers.local?await transaction("readonly",s=>s.get(localKey(owner))):null;await transaction("readwrite",s=>{if(d.provider===S.providers.local){const previous=Array.isArray(saved)?saved:saved?[saved]:[];s.put([...previous.filter(x=>x.rootId!==d.rootId),{handle:root,rootId:d.rootId}],localKey(owner));s.put(root,owner)}return s.put(d,selectionKey(owner))});return d}

// A successful capability probe is advisory only. Every real operation still uses the owner-bound Worker authorization and version checks.
const capabilityKeys=Object.freeze(["create","read","update","deleteFile","deleteDirectory"]);
export const managementComplete=result=>capabilityKeys.every(k=>result?.[k]===true)&&Array.isArray(result.errors)&&result.errors.length===0;
export function validProbeMemory(value,identity,now=Date.now()){return value?.identity===identity&&value?.version===CORE.version&&Number.isFinite(value.checkedAt)&&now>=value.checkedAt&&now-value.checkedAt<CORE.agentStorage.sessionSeconds*1000&&managementComplete(value.result)}
export async function cloudManagementProbe(handle,descriptor,{record=()=>{},force=false}={}){
 const identity=storageIdentity(descriptor),key=JSON.stringify([CORE.storage.store,"cloud-management-probe",identity]);let saved=null;
 if(!force)try{saved=await transaction("readonly",s=>s.get(key))}catch{}
 if(validProbeMemory(saved,identity)){record("storage","storage_probe_memory",{ok:true,cache:"hit"});return {...saved.result,errors:[]}}
 record("storage","storage_probe_memory",{cache:"miss"});const result=await probeManagement(handle,{compact:true});
 try{await transaction("readwrite",s=>managementComplete(result)?s.put({identity,version:CORE.version,checkedAt:Date.now(),result},key):s.delete(key))}catch{}
 return result
}
