import {CORE} from "./linkcore.js?v=0116";
const E=CORE.storageProvider.events;
export const storageProgressStages=Object.freeze([E.authVerify,E.rootResolve,E.manifestRead,"storage_management_probe",E.indexLoad,E.uiRender]);
export function createStorageProgress({dialog,bar,label,count,cancelButton,t,record}){
 let chain=null,done=new Set(),current=null,timer=null;
 function paint(){bar.max=storageProgressStages.length;bar.value=done.size;const state=chain?.task?.state;label.textContent=t(state==="cancelling"?"storageCancelling":state==="committing"?"storageFinishing":current||"storageVerifying");const seconds=chain?Math.floor((performance.now()-chain.start)/1000):0;count.textContent=done.size+"/"+storageProgressStages.length+" · "+new Intl.NumberFormat(undefined,{style:"unit",unit:"second",unitDisplay:"short"}).format(seconds);if(cancelButton)cancelButton.disabled=state!=="running"}
 function begin(c){chain=c;done=new Set();current=null;paint();if(!dialog.open)dialog.showModal();clearInterval(timer);timer=setInterval(paint,CORE.storageProvider.progress.refreshMs);record("ui","storage_progress_open",{chainId:c.chainId})}
 function stage(c,event,phase,ok){if(c!==chain||!storageProgressStages.includes(event))return;current=event;if(phase==="end"&&ok)done.add(event);paint()}
 function end(c){if(c!==chain)return;chain=null;clearInterval(timer);timer=null;if(dialog.open)dialog.close();record("ui","storage_progress_close",{chainId:c.chainId})}
 dialog.addEventListener("cancel",e=>e.preventDefault());cancelButton?.addEventListener("click",()=>{if(chain?.task?.cancel())paint()});return {begin,stage,end,paint};
}
