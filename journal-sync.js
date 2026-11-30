import {CORE} from "./linkcore.js?v=0030";
import {ownEvents} from "./journal.js?v=0030";
const key="cluster-note.remote-session",api=CORE.apiOrigin;
let session=null,owner=null,timer=null,pending=null,epoch=0,clearing=false;
const consentKey=sub=>"cluster-note.remote-consent."+sub;
const optOutKey=sub=>"cluster-note.remote-disabled."+sub;
export function remoteEnabled(sub){try{return localStorage.getItem(optOutKey(sub))!=="1"}catch{return true}}
export function setRemoteEnabled(sub,enabled){if(enabled)localStorage.removeItem(optOutKey(sub));else localStorage.setItem(optOutKey(sub),"1");if(!enabled)revokeRemote(sub)}
export function remoteConnected(sub){return session?.sub===sub}
const sent=new Set();
async function request(path,method,data,credential){const r=await fetch(api+path,{method,headers:{"Content-Type":"application/json",...(credential?{Authorization:"Bearer "+credential}:{})},...(data?{body:JSON.stringify(data)}:{})});if(!r.ok)throw Error("remote_"+r.status);return r.json()}
export async function connectRemote(profile,remember){if(!remoteEnabled(profile.sub))return;const generation=++epoch;session=null;let since=Date.now();try{const old=Number(localStorage.getItem(consentKey(profile.sub)));if(old>0&&old<=since)since=old;localStorage.setItem(consentKey(profile.sub),String(since))}catch{}try{localStorage.removeItem(key)}catch{}try{const r=await request("/auth/user","POST",{accessToken:profile.accessToken,remember});if(epoch!==generation||r.sub!==profile.sub)return;session={sub:r.sub,token:r.token,since};if(remember)try{localStorage.setItem(key,JSON.stringify(session))}catch{};void flush()}catch(e){console.warn("Remote journal authorization unavailable",e.message)}}
export function restoreRemote(sub){if(!remoteEnabled(sub))return;try{const r=JSON.parse(localStorage.getItem(key));if(r?.sub===sub&&typeof r.token==="string"&&Number.isFinite(r.since))session=r}catch{}}
export function beginRemote(sub){owner=sub;clearInterval(timer);timer=setInterval(()=>void flush(),30000);void flush()}
export function revokeRemote(sub){try{localStorage.removeItem(consentKey(sub))}catch{}endRemote()}
export function endRemote(){epoch++;clearInterval(timer);timer=null;owner=null;session=null;sent.clear();try{localStorage.removeItem(key)}catch{}}
async function flush(){if(pending||clearing||!owner||!remoteEnabled(owner)||session?.sub!==owner)return;const credential=session.token,sub=owner,generation=epoch;pending=(async()=>{try{const rows=(await ownEvents()).filter(e=>!sent.has(e.id)&&Date.parse(e.ts)>=Math.max(session.since,Date.now()-30*86400000));for(let i=0;i<rows.length;i+=100){if(epoch!==generation||owner!==sub||clearing)return;const batch=rows.slice(i,i+100).map(({id,ts,kind,event,status,durationMs,ok})=>({id,ts,kind,event,status,durationMs,ok}));const result=await request("/user/logs","POST",{events:batch},credential);if(epoch!==generation)return;for(const id of result.accepted)sent.add(id);}}catch(e){console.warn("Remote journal sync unavailable",e.message)}})();try{await pending}finally{pending=null}}
export async function clearRemote(sub){if(session?.sub!==sub)return;clearing=true;try{await pending;await request("/user/logs","DELETE",null,session.token);sent.clear()}finally{clearing=false}}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")void flush()});
window.addEventListener("online",()=>void flush());
