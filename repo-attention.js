// First exposure is consumed durably BEFORE animation. Never infer unseen from a failed read.
const marker="cluster-note.attention.repoAdd";
function claimIDB(){return new Promise((resolve,reject)=>{
 const r=indexedDB.open("cluster-note-ui",1);
 r.onupgradeneeded=()=>r.result.createObjectStore("hints");
 r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("blocked"));
 r.onsuccess=()=>{const d=r.result;let fresh=false;try{
 const tx=d.transaction("hints","readwrite"),s=tx.objectStore("hints"),get=s.get("repoAdd");
 get.onsuccess=()=>{fresh=get.result!==true;if(fresh)s.put(true,"repoAdd")};
 tx.oncomplete=()=>{d.close();resolve(fresh)};tx.onabort=tx.onerror=()=>{d.close();reject(tx.error)};
 }catch(e){d.close();reject(e)}};
})}
export async function claimRepoAttention(){
 let legacy=false,readable=false;
 try{legacy=localStorage.getItem(marker)==="1";readable=true}catch{}
 if(legacy){try{await claimIDB()}catch{}return false}
 try{const fresh=await claimIDB();try{localStorage.setItem(marker,"1")}catch{}return fresh}
 catch{
  // No animation when persistence cannot be verified.
  if(!readable)return false;
  try{if(localStorage.getItem(marker)==="1")return false;localStorage.setItem(marker,"1");return localStorage.getItem(marker)==="1"}catch{return false}
 }
}
export function createRepoAttention({claim=claimRepoAttention,paint}){
 let state="idle",eligible=false;
 function dismiss(){state="spent";paint(false)}
 function update({loaded,empty,visible,available}){
  eligible=loaded&&empty&&visible&&available;
  if(state==="active"){if(!eligible)dismiss();return}
  if(state!=="idle"||!loaded||!visible)return;
  // Existing repositories are evidence of prior use. Consume without displaying.
  if(empty&&!available)return;
  state="claiming";const show=eligible;
  void Promise.resolve().then(claim).then(fresh=>{
   if(state!=="claiming")return;
   state=fresh&&show&&eligible?"active":"spent";paint(state==="active")
  },()=>{dismiss()});
 }
 return {update,dismiss};
}
