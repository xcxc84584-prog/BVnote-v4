import {transportMetrics,storageStage} from "./storage-telemetry.js?v=0095";
import {CORE} from "./linkcore.js?v=0095";
import {createCloudIO} from "./cloud-io.js?v=0095";
import {createCloudRequest,openCloudFilesystem} from "./cloud-filesystem.js?v=0095";
const C=CORE.storageProvider,D=CORE.agentStorage;
const resumeKey=D.bindingKey+"."+C.cloud.bindingScope;
export function createCloudSelection({credential,record,fetcher=fetch,storage=()=>sessionStorage,redirect=url=>location.assign(url),getChain=()=>null,mirrorCredential=credential}){
 async function request(owner,path,body,signal,explicitChain){signal?.throwIfAborted();const session=await (body.reuseRoot?mirrorCredential:credential)(owner);signal?.throwIfAborted();if(!session?.token)throw Error(C.errors.reauthorize);const started=performance.now();const chainId=explicitChain||getChain()?.chainId||crypto.randomUUID(),requestId=crypto.randomUUID();let status=null,ok=false,bytesIn=0,bytesOut=0;try{const payload=JSON.stringify(body);bytesIn=new TextEncoder().encode(payload).length;const r=await fetcher(CORE.apiOrigin+path,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.token},body:payload,cache:"no-store",signal:signal?AbortSignal.any([signal,AbortSignal.timeout(D.timeoutMs)]):AbortSignal.timeout(D.timeoutMs)});status=r.status;const raw=await r.text();bytesOut=new TextEncoder().encode(raw).length;const data=JSON.parse(raw);if(!r.ok){const e=Error(data.error||"failed");if(typeof data.diagnostic==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(data.diagnostic))e.diagnostic=data.diagnostic;throw e}signal?.throwIfAborted();ok=true;return data}finally{record("http",C.events.http,{chainId,requestId,route:path,method:"POST",status,ok,...transportMetrics(bytesIn,bytesOut,performance.now()-started)})}}
 async function open(owner,{authorize=false,rootId,verified=false,signal,chainId,reuseRoot=false}={}){
  try{await storageStage(record,getChain(),C.events.authVerify,()=>verified?Promise.resolve():request(owner,D.verifyPath,{scope:C.cloud.bindingScope,...(reuseRoot?{reuseRoot:true}:{})},signal,chainId))}catch(e){
   if(e.message!==C.errors.reauthorize||!authorize)throw e;
   await startAuthorization(owner,signal);return null;
  }
  signal?.throwIfAborted();return connect(owner,rootId,signal,chainId,reuseRoot);
 }
 async function startAuthorization(owner,signal){const result=await request(owner,D.startPath,{scope:C.cloud.bindingScope},signal),url=new URL(result.url);
   if(url.origin!==new URL(D.authorizeUrl).origin)throw Error("failed");
   signal?.throwIfAborted();storage().setItem(resumeKey,JSON.stringify({owner,createdAt:Date.now()}));redirect(url.href);
 }
 async function connect(owner,rootId,signal,chainId,reuseRoot){signal?.throwIfAborted();
  const abort=new AbortController(),cancel=()=>abort.abort();signal?.addEventListener("abort",cancel,{once:true});const transport=createCloudRequest({getToken:async()=>(await (reuseRoot?mirrorCredential:credential)(owner))?.token,fetcher,record,signal:abort.signal,getChain:()=>chainId?{chainId}:getChain()});
  try{const v=await storageStage(record,getChain(),C.events.rootResolve,()=>openCloudFilesystem({owner,request:createCloudIO(transport,{signal:abort.signal,record,batch:true}),rootId,cacheReads:true,record}));if(!chainId)signal?.removeEventListener("abort",cancel);return {...v,dispose(){signal?.removeEventListener("abort",cancel);abort.abort();v.dispose()}}}catch(e){signal?.removeEventListener("abort",cancel);abort.abort();throw e}
 }
 function resume(owner,url=location.href){const u=new URL(url);if(!u.searchParams.has("driveSetup"))return null;let saved;try{saved=JSON.parse(storage().getItem(resumeKey)||"null")}catch{}if(!saved)return null;try{storage().removeItem(resumeKey)}catch{}const result=u.searchParams.get("driveSetup"),detail=u.searchParams.get("driveDiagnostic"),diagnostic=typeof detail==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(detail)?detail:null;u.searchParams.delete("driveSetup");u.searchParams.delete("driveDiagnostic");if(saved.owner!==owner||!Number.isFinite(saved.createdAt)||saved.createdAt>Date.now()||Date.now()-saved.createdAt>D.stateSeconds*1000)return {url:u.href,ok:false};return {url:u.href,ok:result==="ok",diagnostic}}
 function clear(){try{storage().removeItem(resumeKey)}catch{}}
 return {open,startAuthorization,resume,clear};
}
