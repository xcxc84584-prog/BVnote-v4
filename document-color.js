import {CORE} from "./linkcore.js?v=0056";
const labels={"zh-TW":"自動著色",en:"Auto color",fr:"Couleurs auto",ja:"自動配色",es:"Color automático",hi:"स्वतः रंग"};
export function colorPreference(value){return value!=="false"}
export function colorLabel(locale){return labels[locale]||labels.en}
export function createDocumentColorSwitch({dialog,format,record}){
 const key=CORE.keys.documentColor+"."+format,element=document.createElement("label"),input=document.createElement("input"),label=document.createElement("span");element.className="docColorSwitch";input.type="checkbox";input.setAttribute("role","switch");element.append(input,label);
 function apply(value){input.checked=value;dialog.dataset.autoColor=String(value)}
 function restore(){let saved=null;try{saved=localStorage.getItem(key)}catch{}apply(colorPreference(saved))}
 function updateLabels(){const text=colorLabel(document.documentElement.lang);label.textContent=text;input.setAttribute("aria-label",text);element.title=text}
 input.onchange=()=>{apply(input.checked);try{localStorage.setItem(key,String(input.checked))}catch{}record("ui","workspace_document_auto_color",{format,enabled:input.checked})};
 restore();updateLabels();return {element,restore,labels:updateLabels}
}
