import {CORE} from "../linkcore.js?v=0117";
const S=CORE.adminSettings;
export const defaults=()=>({retention_days:S.logRetentionDays,log_poll_seconds:S.logPollSeconds,read_attachment_hours:S.readAttachmentRetentionHours});
const fields=[["retention","retention_days",S.logRetentionOptions],["logPoll","log_poll_seconds",S.logPollOptions],["readRetention","read_attachment_hours",S.readAttachmentRetentionOptions]];
// One write at a time; edits made during a request are never overwritten by its response.
export function createSettingsQueue({save,onState=()=>{},onSaved=()=>{},schedule=setTimeout,cancel=clearTimeout,clock=Date.now}){
 let value=defaults(),revision=0,committed=0,timer=null,inflight=false,enabled=false,generation=0,due=0,state="adminSettingsSynced";
 const signal=k=>{state=k;onState(k)};
 function stop(){generation++;enabled=false;cancel(timer);timer=null;inflight=false;revision=committed=0;value=defaults();due=0;signal("adminSettingsSynced")}
 function start(v){stop();value={...defaults(),...v};enabled=true;return {...value}}
 function arm(){cancel(timer);timer=schedule(()=>{timer=null;void flush()},Math.max(0,due-clock()))}
 function change(patch){if(!enabled)return;value={...value,...patch};revision++;due=clock()+S.autoSaveMs;signal("adminSettingsPending");arm()}
 async function flush(){if(!enabled||inflight||revision===committed)return;const g=generation,r=revision,snapshot={...value};cancel(timer);timer=null;inflight=true;signal("adminSettingsSaving");let ok=false;try{await save(snapshot);if(g!==generation)return;committed=r;ok=true;onSaved(snapshot);signal(revision===committed?"adminSettingsSynced":"adminSettingsPending")}catch{if(g===generation)signal("adminSettingsFailed")}finally{if(g===generation){inflight=false;if(revision!==r)arm();else if(ok&&revision!==committed)arm()}}}
 function retry(){if(enabled){due=clock();void flush()}}
 return {start,stop,change,retry,flush,get pending(){return enabled&&revision!==committed},get state(){return state}};
}
export function createAdminSettings({call,t,notice,onSaved,active}){
 const $=id=>document.getElementById(id),root=$("systemPage");let ready=false,loading=null,epoch=0,resetting=false,loadFailed=false;
 root.style.setProperty("--system-gap",S.uiGapPx+"px");root.style.setProperty("--system-control-size",CORE.repositories.explorer.buttonPx+"px");
 const queue=createSettingsQueue({save:v=>call("/admin/settings","PUT",v),onSaved,onState:()=>localize()});
 function localize(){ $("logsReset").disabled=!ready||resetting;const k=queue?.state||"adminSettingsSynced";$("systemSyncStatus").textContent=ready?t(k):t(loadFailed?"adminSettingsFailed":"adminSettingsLoading");$("systemRetry").hidden=ready?k!=="adminSettingsFailed":!loadFailed}
 function fill(v){for(const [id,key,options] of fields){const e=$(id),values=[...new Set([...options,v[key]])].sort((a,b)=>a-b);e.replaceChildren(...values.map(x=>new Option(String(x),String(x))));e.value=String(v[key]);e.disabled=false}}
 for(const [id,key] of fields){$(id).disabled=true;$(id).onchange=()=>{if(ready)queue.change({[key]:Number($(id).value)})}}
 $("systemRetry").onclick=()=>ready?queue.retry():void load();
 async function load(){if(ready)return;if(loading)return loading;const g=epoch;loadFailed=false;localize();loading=(async()=>{try{const v=await call("/admin/settings");if(g!==epoch||!active())return;const values=queue.start(v);ready=true;fill(values);onSaved(values);localize()}catch(e){if(g===epoch){loadFailed=true;notice(e.message);localize()}}})();try{await loading}finally{if(g===epoch)loading=null}}
 function stop(){epoch++;ready=false;loadFailed=false;loading=null;queue.stop();for(const [id] of fields)$(id).disabled=true;$("logsResetDialog").close()}
 $("logsReset").onclick=()=>{if(ready&&!resetting)$("logsResetDialog").showModal()};
 $("logsResetCancel").onclick=()=>$("logsResetDialog").close();
 $("logsResetApply").onclick=async()=>{if(resetting||!active())return;const g=epoch;resetting=true;localize();$("logsResetApply").disabled=true;try{await call("/admin/logs/reset","POST",{confirm:true});if(g===epoch){$("logsResetDialog").close();notice(t("adminLogsResetDone"))}}catch(e){if(g===epoch)notice(e.message)}finally{resetting=false;localize();$("logsResetApply").disabled=false}};
 window.addEventListener("beforeunload",e=>{if(queue.pending){e.preventDefault();e.returnValue=""}});
 return {load,stop,localize,queue};
}
