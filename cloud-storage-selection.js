import {CORE} from "./linkcore.js?v=0078";
import {createCloudRequest,openCloudFilesystem} from "./cloud-filesystem.js?v=0078";
const C=CORE.storageProvider,D=CORE.agentStorage;
const resumeKey=D.bindingKey+"."+C.cloud.bindingScope;
export function createCloudSelection({credential,record,fetcher=fetch,storage=()=>sessionStorage,redirect=url=>location.assign(url)}){
 async function request(owner,path,body){const session=await credential(owner);if(!session?.token)throw Error(C.errors.reauthorize);const started=performance.now();let status=null,ok=false;try{const r=await fetcher(CORE.apiOrigin+path,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.token},body:JSON.stringify(body),cache:"no-store",signal:AbortSignal.timeout(D.timeoutMs)});status=r.status;const data=await r.json();if(!r.ok)throw Error(data.error||"failed");ok=true;return data}finally{record("http",C.events.http,{route:path,status,ok,durationMs:Math.round(performance.now()-started)})}}
 async function open(owner,{authorize=false,rootId}={}){
  try{await request(owner,D.verifyPath,{scope:C.cloud.bindingScope})}catch(e){
   if(e.message!==C.errors.reauthorize||!authorize)throw e;
   await startAuthorization(owner);return null;
  }
  return connect(owner,rootId);
 }
 async function startAuthorization(owner){const result=await request(owner,D.startPath,{scope:C.cloud.bindingScope}),url=new URL(result.url);
   if(url.origin!==new URL(D.authorizeUrl).origin)throw Error("failed");
   storage().setItem(resumeKey,JSON.stringify({owner,createdAt:Date.now()}));redirect(url.href);
 }
 async function connect(owner,rootId){
  const abort=new AbortController();const transport=createCloudRequest({getToken:async()=>(await credential(owner))?.token,fetcher,record,signal:abort.signal});
  try{const v=await openCloudFilesystem({owner,request:transport,rootId});return {...v,dispose(){abort.abort();v.dispose()}}}catch(e){abort.abort();throw e}
 }
 function resume(owner,url=location.href){const u=new URL(url);if(!u.searchParams.has("driveSetup"))return null;let saved;try{saved=JSON.parse(storage().getItem(resumeKey)||"null")}catch{}if(!saved)return null;try{storage().removeItem(resumeKey)}catch{}const result=u.searchParams.get("driveSetup");u.searchParams.delete("driveSetup");u.searchParams.delete("driveDiagnostic");if(saved.owner!==owner||!Number.isFinite(saved.createdAt)||saved.createdAt>Date.now()||Date.now()-saved.createdAt>D.stateSeconds*1000)return {url:u.href,ok:false};return {url:u.href,ok:result==="ok"}}
 function clear(){try{storage().removeItem(resumeKey)}catch{}}
 return {open,startAuthorization,resume,clear};
}
