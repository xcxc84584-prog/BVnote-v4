// Durable fallback independent of the repository list and account.
const db=()=>new Promise((resolve,reject)=>{const r=indexedDB.open("cluster-note-ui",1);r.onupgradeneeded=()=>r.result.createObjectStore("hints");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
async function access(write){const d=await db();try{return await new Promise((resolve,reject)=>{const tx=d.transaction("hints",write?"readwrite":"readonly"),s=tx.objectStore("hints"),r=write?s.put(true,"repoAdd"):s.get("repoAdd");tx.oncomplete=()=>resolve(r.result);tx.onerror=tx.onabort=()=>reject(tx.error)})}finally{d.close()}}
export async function loadRepoAttention(){try{return await access(false)===true}catch{return false}}
export async function saveRepoAttention(){try{await access(true)}catch{}}
