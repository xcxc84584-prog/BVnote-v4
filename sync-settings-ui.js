import {CORE} from "./linkcore.js?v=0090";
import {t} from "./language.js?v=0090";
import {beginInteraction,finishInteraction,observeFrame} from "./foreground-performance.js?v=0090";
import {manualTransferEnabled,automaticTransferEnabled,chatTransferEnabled} from "./sync-policy.js?v=0090";
import {initConflictManager} from "./conflict-manager-ui.js?v=0090";
import {syncPreferences} from "./sync-preferences.js?v=0090";
import {createLocalStore,localScope} from "./local-store.js?v=0090";
const C=CORE.storageProvider.cloudCommit,U=CORE.storageProvider.syncUI;
export function initSyncSettings({getContext,record,preferences=syncPreferences,getSession=()=>null,store=createLocalStore()}){
 const $=id=>document.getElementById(id),dialog=$("performanceDialog"),batch=$("syncBatch"),interval=$("syncInterval"),now=$("syncNow"),state=$("syncState"),error=$("syncSettingsError"),exportConflicts=$("syncExportConflicts");
 const details=$("syncDetails");
 for(const [key,value] of Object.entries(U.layout))document.documentElement.style.setProperty("--sync-ui-"+key.replace(/[A-Z]/g,c=>"-"+c.toLowerCase()),value+"px");
 now.hidden=true;
 const conflictManager=initConflictManager({getContext,getSession,store,record,t,onChange:()=>void refresh()});
 let generation=0,timer=null,working=false,reading=false,lastScope=null;
 details.querySelector("summary").addEventListener("click",()=>{
  const opening=!details.open,event=opening?U.events.detailsOpen:U.events.detailsClose,chain=beginInteraction(record,event);
  requestAnimationFrame(()=>{const ok=dialog.open&&details.open===opening;record("ui",event,{chainId:chain.chainId,ok,durationMs:Math.round(performance.now()-chain.start)});finishInteraction(record,chain,ok?"complete":"cancelled");if(ok)observeFrame(record,chain,()=>dialog.open&&details.open===opening)});
 });
 interval.min=C.minIntervalMs/1000;interval.max=C.maxIntervalMs/1000;
 function label(key){state.dataset.t=key;state.textContent=t(key)}
 function clear(){conflictManager.setAvailable(false);exportConflicts.disabled=true;for(const id of ["syncPending","syncBytes","syncConflicts","syncLastAck"])$(id).textContent="—"}
 function render(){const p=preferences.value;batch.checked=automaticTransferEnabled()&&p.batch;batch.disabled=interval.disabled=!automaticTransferEnabled();interval.value=p.intervalMs/1000;error.textContent="";void refresh()}
 function save(){if(!automaticTransferEnabled())return true;try{preferences.set({batch:batch.checked,intervalMs:Number(interval.value)*1000});error.textContent="";record("ui","sync_settings",{ok:true});void refresh();return true}catch{error.textContent=t("syncPrefsFailed");return false}}
 async function refresh(){if(!dialog.open)return;const ctx=getContext(),scopeKey=ctx?localScope(ctx):null;if(scopeKey!==lastScope){lastScope=scopeKey;generation++;clear();now.disabled=true}if(reading)return;const epoch=++generation;now.disabled=true;if(!ctx){clear();label(getSession()?.mirror?"cloudMirrorHint":"syncUnavailable");return}
  if(!manualTransferEnabled()){clear();label("syncDisabled");return}
  reading=true;const scope=localScope(ctx),session=getSession();try{const r=await store.summary(ctx);if(epoch!==generation||!dialog.open||!getContext()||localScope(getContext())!==scope)return;
   const num=new Intl.NumberFormat(document.documentElement.lang,{maximumFractionDigits:1});$("syncPending").textContent=num.format(r.pendingCount);$("syncBytes").textContent=num.format(r.pendingBytes/1024)+" KB";$("syncConflicts").textContent=num.format(r.conflictCount);exportConflicts.disabled=!r.conflictCount;conflictManager.setAvailable(!!r.conflictCount&&!!session&&!session.mirror&&!session.status?.running);$("syncLastAck").textContent=r.lastAckAt?new Intl.DateTimeFormat(document.documentElement.lang,{dateStyle:"short",timeStyle:"short"}).format(r.lastAckAt):t("syncNever");
   const status=session?.status;label(working||status?.running?"syncRunning":r.conflictCount||status?.blocked?"syncBlocked":navigator.onLine===false?"syncOffline":!session?"syncUnavailable":status?.reason==="sync_cancelled"?"syncPaused":r.pendingCount?"syncLocalSaved":r.lastAckAt?"syncSynced":!automaticTransferEnabled()||!preferences.value.batch?"syncPaused":"syncNever");now.disabled=!chatTransferEnabled()||working||!session||navigator.onLine===false;record("storage","sync_summary",{count:r.pendingCount,bytes:r.pendingBytes})
  }catch{if(epoch===generation)label("syncError")}finally{reading=false}}
 now.onclick=async()=>{const session=getSession();if(!chatTransferEnabled()||!session||working)return;working=true;now.disabled=true;label("syncRunning");try{await session.flush()}catch{label("syncError")}finally{working=false;void refresh()}};
 exportConflicts.onclick=async()=>{const ctx=getContext();if(!ctx||exportConflicts.disabled||!manualTransferEnabled())return;const epoch=generation,scope=localScope(ctx);exportConflicts.disabled=true;try{const rows=await store.conflicts(ctx);if(epoch!==generation||!dialog.open||!getContext()||localScope(getContext())!==scope)return;const replacer=(k,v)=>v instanceof Blob?{type:"Blob",size:v.size,mime:v.type,omitted:true}:v;const blob=new Blob([JSON.stringify({schema:1,conflicts:rows},replacer,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");try{a.href=url;a.download="cluster-note-sync-conflicts.json";document.body.append(a);a.click()}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),CORE.storageProvider.syncUI.refreshMs)}record("ui","sync_conflict_export",{ok:true,count:rows.length})}catch{error.textContent=t("syncError")}finally{void refresh()}};
 function open(){details.open=false;render();clearInterval(timer);timer=setInterval(()=>void refresh(),U.refreshMs)}
 function close(){conflictManager.invalidate();details.open=false;generation++;lastScope=null;clearInterval(timer);timer=null;clear();now.disabled=true;void store.close()}
 dialog.addEventListener("close",close);document.addEventListener("localechange",()=>void refresh());
 return {open,save,close};
}
