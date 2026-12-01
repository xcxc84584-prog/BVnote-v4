import {PerformanceQueue} from "./performance-queue.js?v=0059";
import {perf} from "./performance-monitor.js?v=0059";
import {CORE} from "./linkcore.js?v=0059";
import {ownEvents} from "./journal.js?v=0059";
const P=CORE.performance;
const key="cluster-note.remote-session",api=CORE.apiOrigin;
let session=null,owner=null,timer=null,pending=null,epoch=0,clearing=false;
const consentKey=sub=>"cluster-note.remote-consent."+sub;
const optOutKey=sub=>"cluster-note.remote-disabled."+sub;
export function remoteEnabled(sub){try{return localStorage.getItem(optOutKey(sub))!=="1"}catch{return true}}
export function setRemoteEnabled(sub,enabled){if(enabled)localStorage.removeItem(optOutKey(sub));else localStorage.setItem(optOutKey(sub),"1");if(!enabled)revokeRemote(sub)}
export function remoteConnected(sub){return session?.sub===sub}
const sent=new Set();let perfTimer=null,perfSubmitTimer=null,perfPending=null,perfRetryAt=0,perfAbort=null;
const perfQueue=new PerformanceQueue();
function samplePerf(){if(clearing||!owner||!remoteEnabled(owner)||document.visibilityState!=="visible")return;const r=perf.snapshot();if(Object.keys(r.metrics).length)perfQueue.push({...r,id:crypto.randomUUID()})}
async function flushPerf(){if(perfPending||clearing||!owner||!remoteEnabled(owner)||session?.sub!==owner||Date.now()<perfRetryAt)return;const batch=perfQueue.batch();if(!batch.length)return;const generation=epoch,credential=session.token;const controller=new AbortController();perfAbort=controller;perfPending=(async()=>{try{const r=await request("/user/performance","POST",{reports:batch},credential,controller.signal);if(epoch===generation){perfQueue.accept(r.accepted);perfRetryAt=0}}catch(e){if(epoch===generation){perfRetryAt=Date.now()+P.retryMs;console.warn("PERF upload failed",e?.name||"Error")}}})();try{await perfPending}finally{perfPending=null;if(perfAbort===controller)perfAbort=null}}

async function request(path,method,data,credential,signal){const r=await fetch(api+path,{method,signal,headers:{"Content-Type":"application/json",...(credential?{Authorization:"Bearer "+credential}:{})},...(data?{body:JSON.stringify(data)}:{})});if(!r.ok)throw Error("remote_"+r.status);return r.json()}
export async function connectRemote(profile,remember){if(!remoteEnabled(profile.sub))return;const generation=++epoch;session=null;let since=Date.now();try{const old=Number(localStorage.getItem(consentKey(profile.sub)));if(old>0&&old<=since)since=old;localStorage.setItem(consentKey(profile.sub),String(since))}catch{}try{localStorage.removeItem(key)}catch{}try{const r=await request("/auth/user","POST",{accessToken:profile.accessToken,remember});if(epoch!==generation||r.sub!==profile.sub)return;session={sub:r.sub,token:r.token,since};if(remember)try{localStorage.setItem(key,JSON.stringify(session))}catch{};void flush()}catch(e){console.warn("Remote journal authorization unavailable",e.message)}}
export function restoreRemote(sub){if(!remoteEnabled(sub))return;try{const r=JSON.parse(localStorage.getItem(key));if(r?.sub===sub&&typeof r.token==="string"&&Number.isFinite(r.since))session=r}catch{}}
export function beginRemote(sub){if(owner&&owner!==sub){perfAbort?.abort();perfQueue.clear();perf.reset();sent.clear();epoch++}owner=sub;clearInterval(perfTimer);clearInterval(perfSubmitTimer);perfTimer=setInterval(samplePerf,P.sampleMs);clearInterval(timer);timer=setInterval(()=>void flush(),CORE.journal.submitMs);perfSubmitTimer=setInterval(()=>void flushPerf(),P.submitMs);void flush()}
export function revokeRemote(sub){try{localStorage.removeItem(consentKey(sub))}catch{}endRemote()}
export function endRemote(){epoch++;perfAbort?.abort();clearInterval(perfTimer);clearInterval(perfSubmitTimer);perfQueue.clear();perfRetryAt=0;perf.reset();clearInterval(timer);timer=null;owner=null;session=null;sent.clear();try{localStorage.removeItem(key)}catch{}}
async function flush(){if(pending||clearing||!owner||!remoteEnabled(owner)||session?.sub!==owner)return;const credential=session.token,sub=owner,generation=epoch;pending=(async()=>{try{const rows=(await ownEvents()).filter(e=>!sent.has(e.id)&&Date.parse(e.ts)>=Math.max(session.since,Date.now()-CORE.journal.maxAgeMs));for(let i=0;i<rows.length;i+=CORE.journal.reportBatch){if(epoch!==generation||owner!==sub||clearing)return;const batch=rows.slice(i,i+CORE.journal.reportBatch).map(({id,ts,kind,event,status,durationMs,ok})=>({id,ts,kind,event,status,durationMs,ok}));const result=await request("/user/logs","POST",{events:batch},credential);if(epoch!==generation)return;for(const id of result.accepted)sent.add(id);}}catch(e){console.warn("Remote journal sync unavailable",e.message)}})();try{await pending}finally{pending=null}}
export async function clearRemote(sub){if(session?.sub!==sub)return;const generation=epoch,credential=session.token;clearing=true;try{await Promise.all([pending,perfPending]);if(epoch!==generation||session?.sub!==sub)throw Error("session_changed");await request("/user/logs","DELETE",null,credential);if(epoch===generation){sent.clear();perfQueue.clear();perf.reset()}}finally{clearing=false}}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")void flush()});
window.addEventListener("online",()=>{void flush();void flushPerf()});
