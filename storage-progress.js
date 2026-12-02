import {CORE} from "./linkcore.js?v=0078";
const E=CORE.storageProvider.events;
export const storageProgressStages=Object.freeze([E.authVerify,E.rootResolve,E.manifestRead,"storage_management_probe",E.indexLoad,E.uiRender]);
export function createStorageProgress({dialog,bar,label,count,t,record}){
 let chain=null,done=new Set(),current=null;
 function paint(){bar.max=storageProgressStages.length;bar.value=done.size;label.textContent=t(current||"storageVerifying");count.textContent=done.size+"/"+storageProgressStages.length}
 function begin(c){chain=c;done=new Set();current=null;paint();if(!dialog.open)dialog.showModal();record("ui","storage_progress_open",{chainId:c.chainId})}
 function stage(c,event,phase,ok){if(c!==chain||!storageProgressStages.includes(event))return;current=event;if(phase==="end"&&ok)done.add(event);paint()}
 function end(c){if(c!==chain)return;chain=null;if(dialog.open)dialog.close();record("ui","storage_progress_close",{chainId:c.chainId})}
 dialog.addEventListener("cancel",e=>e.preventDefault());return {begin,stage,end,paint};
}
