// Browser online/visibility are hints only. Durable outbox is the recovery source.
export function attachSyncRecovery({resume,record=()=>{},target=globalThis,document=globalThis.document,online=()=>globalThis.navigator?.onLine!==false}){
 let disposed=false;
 function wake(){if(disposed||!online()||document?.visibilityState==="hidden")return;Promise.resolve().then(()=>{if(!disposed)return resume()}).catch(()=>{try{record("storage","sync_recovery",{ok:false})}catch{}})}
 target.addEventListener?.("online",wake);document?.addEventListener?.("visibilitychange",wake);
 return ()=>{disposed=true;target.removeEventListener?.("online",wake);document?.removeEventListener?.("visibilitychange",wake)};
}
