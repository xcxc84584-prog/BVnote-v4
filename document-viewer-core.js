import {CORE} from "./linkcore.js?v=0118";
// Shared viewer shell primitives; adapters retain format-specific rendering and session guards.
export function el(tag,cls="",text=""){const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n}
export function textEl(tag,cls="",text=""){const n=document.createElement(tag);n.className=cls;n.textContent=text;return n}
export const buttonFactory=make=>(text,fn)=>{const b=make("button","",text);b.type="button";b.onclick=fn;return b};
export const read=(k,f=null)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};
export const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
export const word=words=>i=>(words[document.documentElement.lang]||words.en)[i];
export function labelButtons(pairs){for(const [b,v] of pairs){b.title=v;b.setAttribute("aria-label",v)}}
export function pagedShell(ppt=false){return {dialog:el("dialog",ppt?"pdfViewer pptViewer":"pdfViewer"),head:el("div","pdfHeader"),name:el("strong"),stage:el("div",ppt?"pptStage":"pdfStage"),bar:el("div",ppt?"pdfToolbar pptToolbar":"pdfToolbar"),form:el("form"),input:el("input"),total:el("output"),status:el("p",ppt?"pptStatus":"pdfStatus")}}
export function textShell(md=false){
 const e=textEl,sideHead=e("div","mdOutlineHead"),sideLabel=e("strong"),sideList=e("div","mdOutlineList"),side=e("aside","mdOutline"),scroll=e("div","mdScroll"),content=e("div",md?"mdContent":"textRows");
 sideHead.append(sideLabel);side.append(sideHead,sideList);scroll.append(content);
 return {dialog:e("dialog",md?"mdViewer":"mdViewer textViewer"),head:e("div","mdHead"),name:e("strong"),body:e("div","mdBody"),side,sideHead,sideLabel,sideList,scroll,content,status:e("div","mdStatus"),search:e("div","mdSearch"),query:e("input"),foot:e("div","mdFoot"),form:e("form","mdLineForm"),position:e("input"),total:e("output")};
}
export function mountTextShell(dialog,head,search,status,body,footer){dialog.append(head,search,status,body,footer);document.body.append(dialog);status.setAttribute("role","status");search.hidden=true}
export function editAction(button,t,fn){const b=button(t("fileEditorEdit"),fn);b.className="fileEditorAction";b.hidden=true;return b}
export function toggleSearch(editor,search,query){if(editor.active){editor.search();return}search.hidden=!search.hidden;if(!search.hidden)query.focus()}
export function bindTextViewer(dialog,{back,close,active,resize,labels}){
 dialog.addEventListener("cancel",e=>{e.preventDefault();back()});dialog.addEventListener("close",()=>{if(!dialog.open&&active())close()});window.addEventListener("resize",()=>{if(dialog.open)resize()});document.addEventListener("localechange",labels)
}
export function paletteFilter(id,withDefs=false){
 const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg"),filter=document.createElementNS(ns,"filter"),matrix=document.createElementNS(ns,"feColorMatrix");
 svg.setAttribute("aria-hidden","true");svg.setAttribute("width","0");svg.setAttribute("height","0");svg.style.position="absolute";filter.id=id;filter.setAttribute("color-interpolation-filters","sRGB");matrix.setAttribute("type","matrix");filter.append(matrix);
 if(withDefs){const defs=document.createElementNS(ns,"defs");defs.append(filter);svg.append(defs)}else svg.append(filter);
 return {svg,matrix}
}
export function applyViewerPalette(matrix,paletteRGB,paletteMatrix){const css=getComputedStyle(document.documentElement),bg=paletteRGB(css.getPropertyValue("--bg"),CORE.defaultRGB),fg=paletteRGB(css.getPropertyValue("--text"),[255,255,255]);matrix.setAttribute("values",paletteMatrix(bg,fg).join(" "))}
export function pagedOptions(row,owner,repo,getFile){return {name:row.name,key:JSON.stringify([owner,repo?.id,row.id]),getFile}}
export function lazyViewer(create){let instance;const ensure=()=>instance??=create();return {open:(...args)=>ensure().open(...args),openDraft:(...args)=>ensure().openDraft(...args),close:(...args)=>instance?.close(...args),back:()=>instance?.back(),get opened(){return instance?.opened??false}}}
