// Read-only, continuous virtualized slide viewer. Engine is loaded only on demand.
export function isPptx(row){return row?.kind==="file"&&(String(row.mime||"").split(";")[0].trim().toLowerCase()==="application/vnd.openxmlformats-officedocument.presentationml.presentation"||/\.pptx$/i.test(row.name||""))}
export function slideNumber(value,total){const raw=String(value).trim();if(!/^\d+$/.test(raw))return null;const n=Number(raw);return Number.isSafeInteger(n)&&n>=1&&n<=total?n:null}
export function pinchDistance(touches){return touches.length===2?Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY):0}
const words={
 "zh-TW":["返回","投影片張數","還原大小","載入簡報…","無法開啟或渲染簡報","部分投影片無法顯示","正在準備投影片…","請輸入有效張數","檔案超過檢視上限"],
 en:["Back","Slide number","Reset size","Loading presentation…","Could not open or render presentation","Some slides could not be displayed","Preparing slides…","Enter a valid slide number","File exceeds viewer limit"],
 fr:["Retour","Numéro de diapositive","Rétablir la taille","Chargement…","Impossible d’afficher la présentation","Certaines diapositives sont indisponibles","Préparation des diapositives…","Saisissez un numéro valide","Fichier trop volumineux"],
 ja:["戻る","スライド番号","サイズを戻す","読み込み中…","プレゼンテーションを表示できません","一部のスライドを表示できません","スライドを準備中…","有効な番号を入力","ファイルサイズの上限超過"],
 es:["Atrás","Número de diapositiva","Restablecer tamaño","Cargando presentación…","No se pudo mostrar la presentación","Algunas diapositivas no están disponibles","Preparando diapositivas…","Introduce un número válido","Archivo demasiado grande"],
 hi:["वापस","स्लाइड संख्या","आकार रीसेट करें","प्रस्तुति लोड हो रही है…","प्रस्तुति नहीं खुल सकी","कुछ स्लाइड उपलब्ध नहीं हैं","स्लाइड तैयार हो रही हैं…","मान्य स्लाइड संख्या डालें","फ़ाइल बहुत बड़ी है"]
};
const el=(tag,cls)=>{const node=document.createElement(tag);if(cls)node.className=cls;return node};
let enginePromise;
export function loadPptEngine(url){return enginePromise??=import(url).catch(e=>{enginePromise=null;throw e})}
export function createPptViewer({config:C,record,createDocumentColorSwitch,paletteMatrix,paletteRGB}){
 const dialog=el("dialog","pdfViewer pptViewer"),head=el("div","pdfHeader"),name=el("strong"),stage=el("div","pptStage"),status=el("p","pptStatus"),bar=el("div","pdfToolbar pptToolbar"),form=el("form"),input=el("input"),total=el("output");
 const back=el("button"),fit=el("button");back.type=fit.type="button";back.textContent="←";fit.textContent="⛶";
 const color=createDocumentColorSwitch({dialog,format:"pptx",record,defaultEnabled:false});
 const svgNS="http://www.w3.org/2000/svg",svg=document.createElementNS(svgNS,"svg"),filter=document.createElementNS(svgNS,"filter"),matrix=document.createElementNS(svgNS,"feColorMatrix");svg.setAttribute("aria-hidden","true");svg.setAttribute("width","0");svg.setAttribute("height","0");svg.style.position="absolute";filter.id="pptPaletteFilter";filter.setAttribute("color-interpolation-filters","sRGB");matrix.setAttribute("type","matrix");filter.append(matrix);svg.append(filter);
 dialog.style.setProperty("--pdf-control-size",C.controlPx+"px");dialog.style.setProperty("--pdf-input-width","7ch");
 input.type="text";input.inputMode="numeric";input.autocomplete="off";status.setAttribute("role","status");status.setAttribute("aria-live","polite");head.append(back,name);form.append(input,total);bar.append(form,color.element,fit);dialog.append(svg,head,status,stage,bar);document.body.append(dialog);
 let session=0,viewer=null,key="",page=1,count=0,ready=false,started=0,saveTimer=0,metricsTimer=0,statusIndex=null,editing=false,pinch=null,frame=0,lastFrame=0,frames=0,frameSum=0,lastMetric=0,loading=false,restoring=false;
 const w=i=>(words[document.documentElement.lang]||words.en)[i];
 function setStatus(i){statusIndex=i;status.textContent=i===null?"":w(i)}
 function labels(){back.title=w(0);back.setAttribute("aria-label",w(0));input.setAttribute("aria-label",w(1));fit.title=w(2);fit.setAttribute("aria-label",w(2));color.labels();setStatus(statusIndex)}
 function palette(){const css=getComputedStyle(document.documentElement),bg=paletteRGB(css.getPropertyValue("--bg"),[24,24,24]),fg=paletteRGB(css.getPropertyValue("--text"),[255,255,255]);matrix.setAttribute("values",paletteMatrix(bg,fg).join(" "))}
 function controls(){input.disabled=fit.disabled=!ready;if(!editing)input.value=String(page);total.textContent="/ "+count}
 function read(){try{return JSON.parse(localStorage.getItem(C.positionKey+"."+key)||"null")}catch{return null}}
 function save(){if(!ready||!key||!viewer||restoring)return;try{localStorage.setItem(C.positionKey+"."+key,JSON.stringify({page,scale:viewer.getScale()}))}catch{}}
 function deferSave(){clearTimeout(saveTimer);saveTimer=setTimeout(save,C.saveMs)}
 function measure(now){if(!dialog.open)return;if(lastFrame){frames++;frameSum+=now-lastFrame}lastFrame=now;if(now-lastMetric>=C.metricsMs){if(frames)record("ui","workspace_ppt_frames",{fps:Math.round(frames*1000/Math.max(frameSum,1)),frameMs:Math.round(frameSum/frames*100)/100,canvasBytes:[...stage.querySelectorAll("canvas")].reduce((sum,c)=>sum+c.width*c.height*4,0)});frames=frameSum=0;lastMetric=now}frame=requestAnimationFrame(measure)}
 function close(){save();session++;clearTimeout(saveTimer);clearTimeout(metricsTimer);cancelAnimationFrame(frame);pinch=null;editing=false;restoring=false;if(viewer){try{viewer.destroy()}catch{record("error","workspace_ppt_cleanup",{ok:false})}}viewer=null;stage.replaceChildren();if(started)record("ui","workspace_ppt_close",{durationMs:Math.round(performance.now()-started),page});started=0;ready=loading=false;key="";count=0;page=1;setStatus(null);if(dialog.open)dialog.close()}
 function jump(){if(!ready)return;const n=slideNumber(input.value,count);editing=false;if(n===null){input.value=String(page);input.setCustomValidity(w(7));input.reportValidity();return}input.setCustomValidity("");viewer.scrollToSlide(n-1);record("ui","workspace_ppt_jump",{page:n});input.blur()}
 form.onsubmit=e=>{e.preventDefault();jump()};input.onfocus=()=>{editing=true;input.select()};input.oninput=()=>input.setCustomValidity("");input.onblur=()=>{editing=false;input.setCustomValidity("");controls()};
 fit.onclick=()=>{if(!ready)return;viewer.fitWidth();record("ui","workspace_ppt_fit",{page});deferSave()};back.onclick=close;
 dialog.addEventListener("cancel",e=>{e.preventDefault();close()});dialog.addEventListener("close",()=>{if(!dialog.open&&started)close()});
 stage.addEventListener("touchstart",e=>{if(ready&&e.touches.length===2){pinch={distance:pinchDistance(e.touches),scale:viewer.getScale()};if(e.cancelable)e.preventDefault()}},{passive:false});
 stage.addEventListener("touchmove",e=>{if(!pinch||!ready||e.touches.length!==2)return;if(e.cancelable)e.preventDefault();if(pinch.distance>0)viewer.setScale(Math.max(C.zoomMin,Math.min(C.zoomMax,pinch.scale*pinchDistance(e.touches)/pinch.distance)))},{passive:false});
 for(const event of ["touchend","touchcancel"])stage.addEventListener(event,()=>{pinch=null},{passive:true});
 async function open({name:filename,key:positionKey,getFile}){
  close();const token=session;const active=()=>token===session&&dialog.open;key=positionKey;name.textContent=filename;started=performance.now();loading=true;restoring=true;page=1;count=0;controls();color.restore();labels();palette();setStatus(3);dialog.showModal();lastMetric=performance.now();lastFrame=frames=frameSum=0;frame=requestAnimationFrame(measure);
  try{
   const [lib,file]=await Promise.all([loadPptEngine(C.engineUrl),getFile()]);if(!active())return;
   if(file.size>C.maxFileBytes){setStatus(8);record("error","workspace_ppt_open",{ok:false,reason:"file_limit",bytes:file.size});return}
   const bytes=await file.arrayBuffer();if(!active())return;
   viewer=new lib.PptxScrollViewer(stage,{gap:C.gapPx,paddingLeft:C.gutterPx,paddingRight:C.gutterPx,overscan:C.overscan,enableZoom:true,zoomMin:C.zoomMin,zoomMax:C.zoomMax,dpr:Math.min(globalThis.devicePixelRatio||1,C.maxDpr),mode:typeof OffscreenCanvas==="function"?"worker":"main",progressiveLayout:true,enableHyperlinks:false,enableMediaPlayback:false,enableTextSelection:false,fonts:[],workerTimeoutMs:C.workerTimeoutMs,resourceLimits:C.resourceLimits,imageResources:C.imageResources,
    onVisibleSlideChange(index,n,complete){if(!active())return;const previous=page;page=index+1;count=n;controls();if(ready&&!restoring&&previous!==page){record("ui","workspace_ppt_page",{page,previous});deferSave()}if(!loading&&statusIndex!==4&&statusIndex!==5)setStatus(complete?null:6)},
    onScaleChange(scale){if(!active()||!ready||restoring)return;deferSave();clearTimeout(metricsTimer);metricsTimer=setTimeout(()=>{if(active())record("ui","workspace_ppt_zoom",{scale:viewer.getScale(),page})},C.saveMs)},
    onError(){if(active()){setStatus(4);record("error","workspace_ppt_render",{ok:false,page})}},
    onPartFailure(){if(active()){setStatus(5);record("error","workspace_ppt_part",{ok:false})}},
    onLayoutComplete(error){if(active()&&error){setStatus(4);record("error","workspace_ppt_layout",{ok:false})}}
   });
   await viewer.load(bytes);if(!active())return;
   count=viewer.slideCount;ready=count>0;loading=false;if(!ready)throw Error("empty presentation");const saved=read();viewer.fitWidth();if(saved&&Number.isFinite(saved.scale)&&saved.scale>0)viewer.setScale(Math.min(C.zoomMax,Math.max(C.zoomMin,saved.scale)));const target=slideNumber(saved?.page,count)||1;viewer.scrollToSlide(target-1);page=target;restoring=false;controls();if(statusIndex!==4&&statusIndex!==5)setStatus(viewer.layoutComplete?null:6);record("storage","workspace_ppt_open",{ok:true,pages:count,bytes:file.size,ms:Math.round(performance.now()-started)});deferSave()
  }catch{if(active()){loading=restoring=ready=false;controls();setStatus(4);record("error","workspace_ppt_open",{ok:false});try{viewer?.destroy()}catch{}viewer=null}}
 }
 document.addEventListener("localechange",labels);document.addEventListener("palettechange",()=>{if(dialog.open)palette()});labels();controls();
 return {open,close,get opened(){return dialog.open}}
}
