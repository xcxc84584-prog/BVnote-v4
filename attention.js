// Repository onboarding is device-local; login hints last only for one login visit.
export function createAttention(getStorage){
 const seenIds=new Set(),prefix="cluster-note.attention.";
 const loginIds=new Set(["settings","language"]);
 return {
  enterLogin(){for(const id of loginIds)seenIds.delete(id)},
  seen(id){if(seenIds.has(id))return true;if(loginIds.has(id))return false;try{return getStorage().getItem(prefix+id)==="1"}catch{return false}},
  dismiss(id){seenIds.add(id);if(loginIds.has(id))return;try{getStorage().setItem(prefix+id,"1")}catch{}}
 };
}
