import {CORE} from "./linkcore.js?v=0127";
const labels={"zh-TW":"自動著色",en:"Auto color",fr:"Couleurs auto",ja:"自動配色",es:"Color automático",hi:"स्वतः रंग"};
export function colorPreference(value){return value!=="false"}
export function colorLabel(locale){return labels[locale]||labels.en}
export function createDocumentColorSwitch({dialog,format,record,defaultEnabled=true}){
 const key=CORE.keys.documentColor+"."+format,element=document.createElement("label"),input=document.createElement("input"),label=document.createElement("span");element.className="docColorSwitch";if(format==="pdf"||format==="pptx"){element.classList.add("docColorIcon");label.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-4c-1-1 0-2 1-2h3a3 3 0 0 0 3-3 9 9 0 0 0-9-9Z"/><path d="M7 10h.01M10 6h.01M15 7h.01M18 11h.01" stroke-linecap="round" stroke-width="3"/></svg>'}input.type="checkbox";input.setAttribute("role","switch");element.append(input,label);
 function apply(value){input.checked=value;dialog.dataset.autoColor=String(value)}
 function restore(){let saved=null;try{saved=localStorage.getItem(key)}catch{}apply(saved===null?defaultEnabled:colorPreference(saved))}
 function updateLabels(){const text=colorLabel(document.documentElement.lang);if(format!=="pdf"&&format!=="pptx")label.textContent=text;input.setAttribute("aria-label",text);element.title=text}
 input.onchange=()=>{apply(input.checked);try{localStorage.setItem(key,String(input.checked))}catch{}record("ui","workspace_document_auto_color",{format,enabled:input.checked})};
 restore();updateLabels();return {element,restore,labels:updateLabels}
}
