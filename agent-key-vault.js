import {CORE} from "./linkcore.js?v=0117";
const C=CORE.agentAPI.ai;
const validKey=k=>typeof k==="string"&&k.length<=C.keyMax&&/^sk-[A-Za-z0-9_-]+$/.test(k);
const validOwner=o=>typeof o==="string"&&o.length>0&&o.length<=512;
const bytes=o=>new TextEncoder().encode(o+"\0"+C.profile+"\0"+C.model);
export function createAgentKeyVault({db=()=>globalThis.indexedDB,crypto=()=>globalThis.crypto}={}){
 let queue=Promise.resolve();
 const run=fn=>{const p=queue.then(fn);queue=p.catch(()=>{});return p};
 async function tx(mode,fn){const database=await new Promise((resolve,reject)=>{const req=db().open(C.keyVault,C.keyVaultSchema);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(C.keyVaultStore))req.result.createObjectStore(C.keyVaultStore)};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error("vault_blocked"))});try{return await new Promise((resolve,reject)=>{const t=database.transaction(C.keyVaultStore,mode),r=fn(t.objectStore(C.keyVaultStore));t.oncomplete=()=>resolve(r.result);t.onabort=t.onerror=()=>reject(t.error||Error("vault_failed"))})}finally{database.close()}}
 return {load(owner){return run(async()=>{if(!validOwner(owner))return null;try{const row=await tx("readonly",s=>s.get(owner));if(!row||row.profile!==C.profile||row.model!==C.model)return null;const raw=await crypto().subtle.decrypt({name:"AES-GCM",iv:row.iv,additionalData:bytes(owner)},row.key,row.cipher);const k=new TextDecoder().decode(raw);return validKey(k)?k:null}catch{return null}})},save(owner,secret){return run(async()=>{if(!validOwner(owner)||!validKey(secret))return false;try{const c=crypto(),key=await c.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]),iv=c.getRandomValues(new Uint8Array(12)),cipher=await c.subtle.encrypt({name:"AES-GCM",iv,additionalData:bytes(owner)},key,new TextEncoder().encode(secret));await tx("readwrite",s=>s.put({profile:C.profile,model:C.model,key,iv,cipher},owner));return true}catch{return false}})},remove(owner){return run(async()=>{if(!validOwner(owner))return false;try{await tx("readwrite",s=>s.delete(owner));return true}catch{return false}})}};
}
