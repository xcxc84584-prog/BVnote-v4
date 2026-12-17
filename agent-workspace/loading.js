import {setBrandProgress} from "../brand-logo.js?v=0156";
// Explicitly hide closed dialogs even if a browser or author stylesheet overrides native display.
export function createWorkspaceLoadingScreen(dialog,progress,onCancel,logo){
 dialog.hidden=true;
 function hide(){dialog.hidden=true;if(dialog.open)dialog.close();progress.removeAttribute("value")}
 function show(){if(dialog.open&&!dialog.hidden)return;progress.removeAttribute("value");setBrandProgress(logo,null);dialog.hidden=false;try{if(!dialog.open)dialog.showModal()}catch(e){hide();throw e}}
 dialog.addEventListener("cancel",e=>{e.preventDefault();hide();onCancel()});
 return {show,hide,visible:()=>dialog.open&&!dialog.hidden,setProgress(value,max){if(!dialog.open||dialog.hidden)return;progress.max=max;progress.value=value;setBrandProgress(logo,progress.value,progress.max)}};
}
