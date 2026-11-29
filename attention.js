// Device-local onboarding hints; storage failure must not block normal UI.
export function createAttention(getStorage){
 const seenIds=new Set(),prefix="cluster-note.attention.";
 return {
  seen(id){if(seenIds.has(id))return true;try{return getStorage().getItem(prefix+id)==="1"}catch{return false}},
  dismiss(id){seenIds.add(id);try{getStorage().setItem(prefix+id,"1")}catch{}}
 };
}
