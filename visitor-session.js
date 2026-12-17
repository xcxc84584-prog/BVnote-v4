import {CORE} from "./linkcore.js?v=0152";
const C=CORE.auth.visitor;
export function validVisitor(v){return !!v&&Number.isSafeInteger(v.slot)&&v.slot>0&&typeof v.generation==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.generation)&&v.sub==="visitor:"+v.generation&&v.name==="visitor("+v.slot+")"&&typeof v.token==="string"&&v.token.length>0&&Number.isFinite(v.expiresAt)}
export function readVisitor(storage=localStorage){try{const v=JSON.parse(storage.getItem(C.key));return validVisitor(v)?v:null}catch{return null}}
export async function visitorRoot(v,storage=navigator.storage){if(!validVisitor(v))throw Error("visitor_invalid");const base=await storage.getDirectory();return (await base.getDirectoryHandle(C.directory,{create:true})).getDirectoryHandle(v.generation,{create:true})}
export async function purgeVisitor(v,storage=navigator.storage){if(!validVisitor(v))throw Error("visitor_invalid");try{const p=await (await storage.getDirectory()).getDirectoryHandle(C.directory);await p.removeEntry(v.generation,{recursive:true})}catch(e){if(e.name!=="NotFoundError")throw e}}
export async function loginVisitor({storage=localStorage,fetcher=fetch,purge=purgeVisitor,locks=globalThis.navigator?.locks}={}){
 const run=async()=>{
  const previous=readVisitor(storage);
  const request=async v=>fetcher(CORE.apiOrigin+C.loginPath,{method:"POST",cache:"no-store",headers:{...(v?{Authorization:"Bearer "+v.token}:{})}});
  // Always consult the server before deleting anything, even if the local clock is wrong.
  let r=await request(previous);
  if(previous&&r.status===401){await purge(previous);storage.removeItem(C.key);r=await request(null)}
  if(!r.ok)throw Error("visitorUnavailable");
  const v=await r.json();if(!validVisitor(v)||v.expiresAt<=Date.now())throw Error("visitorUnavailable");
  storage.setItem(C.key,JSON.stringify(v));return {...v,visitor:true,email:v.name};
 };
 return locks?locks.request(C.key,run):run();
}

// A non-renewing status check removes expired browser-managed data on the next online visit,
 // even when the user chooses regular sign-in instead of the visitor button.
export async function cleanupExpiredVisitor({storage=localStorage,fetcher=fetch,purge=purgeVisitor,locks=globalThis.navigator?.locks}={}){
 const run=async()=>{const old=readVisitor(storage);if(!old||old.expiresAt>Date.now())return false;const r=await fetcher(CORE.apiOrigin+C.statusPath,{cache:"no-store",headers:{Authorization:"Bearer "+old.token}});if(r.status!==401)return false;await purge(old);if(readVisitor(storage)?.generation===old.generation)storage.removeItem(C.key);return true};
 return locks?locks.request(C.key,run):run()
}
