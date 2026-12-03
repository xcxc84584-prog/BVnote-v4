import {CORE} from "./linkcore.js?v=0079";
import {manualTransferEnabled,manualTransferSupported} from "./sync-policy.js?v=0079";
import {beginInteraction,finishInteraction,observeFrame} from "./foreground-performance.js?v=0079";
const X=CORE.storageProvider.syncUI.execution;
export function initCloudProgress({getSession,record,t,doc=document,enabled=manualTransferEnabled,supported=manualTransferSupported}){
 const $=id=>doc.getElementById(id),dialog=$("cloudProgressDialog"),bar=$("cloudProgressBar"),close=$("cloudProgressClose"),cancel=$("cloudProgressCancel"),commit=$("wsCloudCommit"),pull=$("wsCloudPull"),note=$("wsCloudNote");
 let current=null,model=null,paintFrame=null;
 function cancelPaint(){if(paintFrame!==null){cancelAnimationFrame(paintFrame);paintFrame=null}}
 function schedulePaint(){if(paintFrame===null)paintFrame=requestAnimationFrame(()=>{paintFrame=null;paint()})}
 const setLabel=(el,key)=>{el.dataset.t=key;el.textContent=t(key)};
 const fmt=n=>new Intl.NumberFormat(doc.documentElement.lang,{maximumFractionDigits:1}).format(n);
 const value=(id,n)=>{$(id).textContent=n==null?"—":String(n)};
 function availability(){const s=getSession(),ready=enabled()&&supported()&&!!s&&globalThis.navigator?.onLine!==false&&!s.status?.running&&!current;commit.disabled=pull.disabled=!ready;setLabel(note,!enabled()?"cloudActionsUnavailable":!s?"syncUnavailable":!supported()?"cloudManualUnsupported":globalThis.navigator?.onLine===false?"syncOffline":s.status?.running||current?"syncRunning":s.mirror?"cloudMirrorHint":"cloudManualHint");return ready}
 function paint(){if(!model)return;const m=model;setLabel($("cloudProgressTitle"),m.mode==="push"?"cloudSubmit":m.mode==="pull"?"cloudPull":"cloudProgressTitle");setLabel($("cloudProgressStatus"),m.result??(current?.stop?"cloudProgressStopping":X.stages[m.stage]??"cloudProgressPending"));if(m.total){bar.max=m.total;bar.value=m.completed??0}else bar.removeAttribute("value");
 value("cloudProgressCount",m.total?fmt(m.completed??0)+" / "+fmt(m.total):null);
 value("cloudProgressStreams",m.streamsTotal==null?null:fmt(m.streamsDone??0)+" / "+fmt(m.streamsTotal));value("cloudProgressAck",m.ackCount==null?null:fmt(m.ackCount));value("cloudProgressMerged",m.merged==null?null:fmt(m.merged));value("cloudProgressReused",m.scan?fmt(m.scan.reused):m.reused==null?null:fmt(m.reused));value("cloudProgressDownloaded",m.scan?fmt(m.scan.downloaded):m.downloaded==null?null:fmt(m.downloaded));value("cloudProgressRemaining",m.remaining==null?null:fmt(m.remaining));value("cloudProgressAttachment",m.attachment?fmt(m.attachment.bytes/1024)+" / "+fmt(m.attachment.total/1024)+" KB":null);close.disabled=!!current;cancel.hidden=!current;cancel.disabled=!!current?.stop}
 function dismiss(){if(current)return false;if(dialog.open)dialog.close();model=null;availability();return true}
 function invalidate(){cancelPaint();const job=current;if(job){current=null;finishInteraction(record,job.chain,"cancelled")}model=null;if(dialog.open)dialog.close();availability()}
 async function run(mode){if(!X.modes.includes(mode)||!availability())return {skipped:true,reason:"sync_unavailable"};const session=getSession(),chain=beginInteraction(record,X.events.dialogOpen),job={session,chain,stop:false,stopAt:null};current=job;model={mode};let outcome="error";
 const valid=()=>current===job&&getSession()===session;
 try{paint();if(!dialog.open)dialog.showModal();record("storage",X.events.dialogOpen,{chainId:chain.chainId,operation:mode,ok:true});observeFrame(record,chain,valid);availability();
 const result=await session[mode]({chainId:chain.chainId,shouldStop:()=>job.stop,onProgress:update=>{if(!valid())return;model={...model,...update,...(Object.hasOwn(update,"reused")?{scan:null}:{})};schedulePaint()}});
 if(!valid())return result;
 model.result=result?.cancelled?"cloudProgressCancelled":result?.blocked?((result.reason==="tsac_capability_unavailable"||result.reason==="tsac_capability_mismatch")?"cloudManualServerUnavailable":result.reason==="reauthorize"?(session.mirror?"cloudMirrorReauthorize":"storageReauthorize"):result.reason==="mirror_conflict"?"cloudMirrorConflict":result.reason==="mirror_missing"?"cloudMirrorMissing":"cloudProgressBlocked"):result?.skipped?"cloudProgressSkipped":result?.partial?"cloudProgressPartial":"cloudProgressComplete";outcome=result?.cancelled?"cancelled":result?.blocked?"blocked":result?.skipped?"skipped":result?.partial?"partial":"complete";return result;
 }catch{if(valid())model.result="cloudProgressFailed";return {failed:true}}
 finally{if(valid()){current=null;cancelPaint();paint();availability();if(job.stopAt!==null)record("storage",X.events.cancelComplete,{chainId:chain.chainId,ok:outcome==="cancelled",durationMs:Math.round(performance.now()-job.stopAt)});record("storage",X.events.dialogResult,{chainId:chain.chainId,operation:mode,ok:outcome==="complete",durationMs:Math.round(performance.now()-chain.start)});finishInteraction(record,chain,outcome);}}
 }
 cancel.addEventListener("click",()=>{if(!current||current.stop)return;current.stop=true;current.stopAt=performance.now();record("ui",X.events.cancelRequested,{chainId:current.chain.chainId,ok:true});paint()});close.addEventListener("click",dismiss);dialog.addEventListener("cancel",e=>{e.preventDefault();dismiss()});dialog.addEventListener("close",()=>{if(!current){model=null;availability()}});doc.addEventListener("localechange",()=>{paint();availability()});globalThis.addEventListener?.("online",availability);globalThis.addEventListener?.("offline",availability);return {run,availability,invalidate};
}
