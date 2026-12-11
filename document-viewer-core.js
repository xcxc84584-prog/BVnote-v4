import {CORE} from "./linkcore.js?v=0130";
// Shared viewer shell primitives; adapters retain format-specific rendering and session guards.
export function el(tag,cls="",text=""){const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n}
export function textEl(tag,cls="",text=""){const n=document.createElement(tag);n.className=cls;n.textContent=text;return n}
export const buttonFactory=make=>(text,fn)=>{const b=make("button","",text);b.type="button";b.onclick=fn;return b};
export const read=(k,f=null)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};
export const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
export const word=words=>i=>(words[document.documentElement.lang]||words.en)[i];
export function labelButtons(pairs){for(const [b,v] of pairs){b.title=v;b.setAttribute("aria-label",v)}}
export function pagedShell(ppt=false){
 const input=el("input"),status=el("p",ppt?"pptStatus":"pdfStatus");
 input.type="text";input.inputMode="numeric";input.autocomplete="off";if(!ppt)input.pattern="[0-9]+";
 status.setAttribute("role","status");status.setAttribute("aria-live","polite");
 return {dialog:el("dialog",ppt?"pdfViewer pptViewer":"pdfViewer"),head:el("div","pdfHeader"),name:el("strong"),stage:el("div",ppt?"pptStage":"pdfStage"),bar:el("div",ppt?"pdfToolbar pptToolbar":"pdfToolbar"),form:el("form"),input,total:el("output"),status}
}
export function textShell(md=false){
 const e=textEl,sideHead=e("div","mdOutlineHead"),sideLabel=e("strong"),sideList=e("div","mdOutlineList"),side=e("aside","mdOutline"),scroll=e("div","mdScroll"),content=e("div",md?"mdContent":"textRows");
 sideHead.append(sideLabel);side.append(sideHead,sideList);scroll.append(content);
 return {dialog:e("dialog",md?"mdViewer":"mdViewer textViewer"),head:e("div","mdHead"),name:e("strong"),body:e("div","mdBody"),side,sideHead,sideLabel,sideList,scroll,content,status:e("div","mdStatus"),search:e("div","mdSearch"),query:e("input"),foot:e("div","mdFoot"),form:e("form","mdLineForm"),position:e("input"),total:e("output")};
}
export function textControls(ui,{back,toggle,hideSearch,step,jump,editor,edit,t,md=false}){
 const {query,search,position,form,total}=ui,b=buttonFactory(textEl),go=b("",()=>jump()),editButton=b(t("fileEditorEdit"),()=>edit());
 editButton.className="fileEditorAction";editButton.hidden=true;
 const controls={closeButton:b("←",()=>back()),sideButton:b("☰",()=>editor().active?editor().tools():toggle()),sideClose:b("×",()=>toggle(false)),searchButton:b("⌕",()=>{if(editor().active){editor().search();return}search.hidden=!search.hidden;if(!search.hidden)query.focus()}),searchClose:b("×",()=>hideSearch()),prev:b("↑",()=>step(-1)),next:b("↓",()=>step(1)),go,editButton};
 query.type="search";position.type="text";position.inputMode="numeric";if(md){position.pattern="[0-9]+";position.autocomplete="off"}form.append(position,total,go);form.onsubmit=e=>{e.preventDefault();jump()};
 Object.assign(ui,controls);return ui
}
export function mountTextShell(ui,color,{headExtras=[],searchExtras=[],sideExtras=[],bodyExtras=[],wrap=null}={}){
 const {dialog,head,name,search,query,status,body,foot,form,side,sideHead,scroll,closeButton,sideButton,sideClose,searchButton,searchClose,prev,next,editButton}=ui;
 sideHead.append(sideClose);side.append(...sideExtras);body.append(side,...bodyExtras,scroll);head.append(closeButton,name,...headExtras,searchButton,sideButton);search.append(query,...searchExtras,prev,next,searchClose);foot.append(form,editButton,color.element);const layout=CORE.textViewer.toolbar;for(const [key,value] of Object.entries(layout))foot.style.setProperty("--text-tool-"+key.replace(/Px$/,"").replace(/[A-Z]/g,m=>"-"+m.toLowerCase()),value+"px");
 if(wrap)wrap.append(foot);dialog.append(head,search,status,body,wrap||foot);document.body.append(dialog);status.setAttribute("role","status");search.hidden=true
}
export function setTextLineTotal(output,value){output.textContent=value;output.title=value}
export function labelTextControls(ui,w,close,positionIndex,prevIndex,nextIndex,extra=[]){
 const {closeButton,sideClose,searchClose,sideButton,searchButton,prev,next,sideLabel,query,position,go}=ui;
 labelButtons([[closeButton,close],[sideClose,close],[searchClose,close],[sideButton,w(0)],[searchButton,w(1)],[prev,w(prevIndex)],[next,w(nextIndex)],...extra]);
 sideLabel.textContent=w(0);query.placeholder=w(1);query.setAttribute("aria-label",w(1));position.setAttribute("aria-label",w(positionIndex));go.textContent=w(3);labelButtons([[go,w(3)]])
}
export function editorBridge(attach,ui,callbacks){
 const {dialog,body,position,total,go,editButton}=ui;let options=null,file=null;
 const editor=attach({...callbacks,dialog,body,position,total,go,button:editButton});
 const start=line=>editor.start({...options,getEditorFile:()=>file},line);
 return {editor,prepare(o){options=o;editButton.hidden=!o},file(f){file=f},edit(line){if(editor.active)void editor.save();else if(options)void start(line)},start,reset(){editor.close();options=file=null;editButton.hidden=true}}
}
export function lineJump(editor,position,total,goLine,onJump){
 if(editor.active){editor.jump();return}const n=Number(position.value);if(!total||!Number.isSafeInteger(n)||n<1||n>total){position.setAttribute("aria-invalid","true");return}
 position.removeAttribute("aria-invalid");goLine(n);position.blur();onJump(n)
}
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

export function lazyViewer(create){let instance;const ensure=()=>instance??=create();return {open:(...args)=>ensure().open(...args),openDraft:(...args)=>ensure().openDraft(...args),close:(...args)=>instance?.close(...args),back:()=>instance?.back(),get opened(){return instance?.opened??false}}}
