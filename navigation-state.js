import {CORE} from "./linkcore.js?v=013";
const C=CORE.repositories.explorer;
const key=owner=>C.navigationKey+"."+owner;
export function validNavigation(p){return !!p&&["home","workspace"].includes(p.page)&&Array.isArray(p.path)&&p.path.every(id=>typeof id==="string"&&/^repo_[0-9a-f-]{36}$/.test(id))&&(p.page!=="workspace"||p.path.length>0)}
function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open(C.navigationDb,C.navigationSchema);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(C.navigationStore))r.result.createObjectStore(C.navigationStore)};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function transaction(mode,fn){const d=await db();try{return await new Promise((resolve,reject)=>{const t=d.transaction(C.navigationStore,mode),r=fn(t.objectStore(C.navigationStore));t.oncomplete=()=>resolve(r.result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error)})}finally{d.close()}}
let pending=Promise.resolve(),sequence=0;
export function writeNavigation(owner,p){if(!owner||!validNavigation(p))return Promise.resolve(false);const snapshot={...p,schema:C.navigationSchema,updatedAt:Date.now(),sequence:++sequence};let local=false;try{localStorage.setItem(key(owner),JSON.stringify(snapshot));local=true}catch{}const task=pending.then(()=>transaction("readwrite",s=>s.put(snapshot,owner))).then(()=>true,()=>local);pending=task;return task}
export async function readNavigation(owner){let local=null,durable=null;try{local=JSON.parse(localStorage.getItem(key(owner))||"null")}catch{}try{await pending;durable=await transaction("readonly",s=>s.get(owner))}catch{}const candidates=[local,durable].filter(validNavigation);return candidates.sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)||(b.sequence||0)-(a.sequence||0))[0]||null}
