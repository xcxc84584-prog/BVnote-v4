// Project side adapter. No access to Plugin internals or physical folder.
import {openProFilesystem} from "./pro.js";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PRO_LABEL="Pro Cloud Storage";
export function proDeviceId(owner,storage=globalThis.localStorage){
 const key="cluster-note.pro-device:"+JSON.stringify(owner);
 let id=storage.getItem(key);if(!UUID.test(id??"")){id=crypto.randomUUID();storage.setItem(key,id)}return id;
}
export async function openProSelection({owner,account,credential,apiOrigin,notify=()=>{},fetcher=fetch,deviceId,storeFactory,signal}){
 const abort=new AbortController(),cancel=()=>abort.abort();signal?.addEventListener("abort",cancel,{once:true});
 if(signal?.aborted)abort.abort();
 try{
  const fs=await openProFilesystem({owner,account,deviceId:deviceId??proDeviceId(owner),notify,storeFactory,request:async(op,body)=>{
   abort.signal.throwIfAborted();
   const session=await credential(owner);if(!session?.token)throw Error("pro_login_required");
   const r=await fetcher(apiOrigin+"/user/pro-storage/"+op,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.token},body:JSON.stringify(body),cache:"no-store",signal:AbortSignal.any([abort.signal,AbortSignal.timeout(20000)])});
   if(!r.ok){const data=await r.json().catch(()=>({}));throw Error(typeof data.error==="string"?data.error:"pro_unavailable")}
   return r.json();
  }});
  if(abort.signal.aborted){await fs.dispose();throw new DOMException("Cancelled","AbortError")}
  return {...fs,descriptor:{schema:1,provider:"pro",owner,rootId:"pro-v1"},dispose(){signal?.removeEventListener("abort",cancel);abort.abort();void fs.dispose().catch(()=>{})}};
 }catch(e){signal?.removeEventListener("abort",cancel);abort.abort();throw e}
}
