import {createDocumentColorSwitch} from "./document-color.js?v=0062";
import {CORE} from "./linkcore.js?v=0062";
const C=CORE.pdf;
const cdn="https://cdn.jsdelivr.net/npm/pdfjs-dist@"+C.version+"/";
let enginePromise;
function engine(){return enginePromise??=import(cdn+"legacy/build/pdf.mjs").then(lib=>{lib.GlobalWorkerOptions.workerSrc=cdn+"legacy/build/pdf.worker.mjs";return lib}).catch(error=>{enginePromise=null;throw error})}
export function isPdf(row){return row?.kind==="file"&&(String(row.mime||"").split(";")[0].trim().toLowerCase()==="application/pdf"||/\.pdf$/i.test(row.name||""))}
export function pageNumber(value,total){const n=Number(value);return Number.isSafeInteger(n)&&n>=1&&n<=total?n:null}
export function rasterSize(width,height,dpr=1){if(!(width>0&&height>0&&Number.isFinite(width)&&Number.isFinite(height)))throw Error("invalid viewport");const scale=Math.min(Math.max(1,dpr||1),Math.sqrt(C.maxCanvasPixels/(width*height)),C.maxCanvasSide/width,C.maxCanvasSide/height);return {width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale))}}
const words={
"zh-TW":["上一頁","下一頁","頁碼","前往","縮小","放大","適合寬度","載入 PDF…","正在渲染…","無法開啟或渲染 PDF","請輸入有效頁碼","輸入 PDF 密碼","密碼錯誤，請重新輸入"],
en:["Previous page","Next page","Page number","Go","Zoom out","Zoom in","Fit width","Loading PDF…","Rendering…","Could not open or render PDF","Enter a valid page number","Enter PDF password","Incorrect password; try again"],
fr:["Page précédente","Page suivante","Numéro de page","Aller","Réduire","Agrandir","Ajuster à la largeur","Chargement du PDF…","Rendu…","Impossible d’ouvrir ou d’afficher le PDF","Numéro de page invalide","Mot de passe du PDF","Mot de passe incorrect"],
ja:["前のページ","次のページ","ページ番号","移動","縮小","拡大","幅に合わせる","PDF を読み込み中…","描画中…","PDF を開けません","有効なページ番号を入力","PDF のパスワード","パスワードが違います"],
es:["Página anterior","Página siguiente","Número de página","Ir","Alejar","Acercar","Ajustar al ancho","Cargando PDF…","Renderizando…","No se pudo abrir o mostrar el PDF","Introduce una página válida","Contraseña del PDF","Contraseña incorrecta"],
hi:["पिछला पृष्ठ","अगला पृष्ठ","पृष्ठ संख्या","जाएँ","छोटा करें","बड़ा करें","चौड़ाई में फिट","PDF लोड हो रहा है…","रेंडर हो रहा है…","PDF नहीं खुल सका","सही पृष्ठ संख्या डालें","PDF पासवर्ड","गलत पासवर्ड"]};
export function tapDirection(x,left,width){return x<left+width/2?-1:1}
export function anchoredPan(p,oldScale,newScale,oldCenter,newCenter){return newCenter-(oldCenter-p)*newScale/oldScale}
// SVG filters map original raster luminance to the app palette without PDF.js color overrides.
export function paletteMatrix(bg,fg){const weights=[.2126,.7152,.0722];return [...bg.flatMap((b,i)=>{const d=(b-fg[i])/255;return [...weights.map((w,j)=>d*w+.35*((i===j?1:0)-w)),0,fg[i]/255]}),0,0,0,1,0]}
export function paletteRGB(value,fallback){const match=String(value).trim().match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i);if(match&&match.slice(1).every(n=>Number(n)<=255))return match.slice(1).map(Number);const hex=String(value).trim().match(/^#([0-9a-f]{6}|[0-9a-f]{3})$/i);if(hex){const h=hex[1].length===3?[...hex[1]].map(x=>x+x).join(""):hex[1];return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16))}return fallback}
const totals={"zh-TW":"共 {n} 頁",en:"of {n}",fr:"sur {n}",ja:"全 {n} ページ",es:"de {n}",hi:"कुल {n} पृष्ठ"};
const svgNS="http://www.w3.org/2000/svg";

function el(tag,cls="",value=""){const n=document.createElement(tag);if(cls)n.className=cls;if(value)n.textContent=value;return n}
export function createPdfViewer({t,record}){
 const dialog=el("dialog","pdfViewer"),head=el("div","pdfHeader"),name=el("strong"),stage=el("div","pdfStage"),pageHost=el("div","pdfPage"),bar=el("div","pdfToolbar"),form=el("form"),input=el("input"),total=el("output"),status=el("p","pdfStatus");
 const w=i=>(words[document.documentElement.lang]||words.en)[i];
 const button=(text,fn)=>{const b=el("button","",text);b.type="button";b.onclick=fn;return b};
 const closeButton=button("←",()=>back()),submit=button(w(3),()=>jump());
 const svg=document.createElementNS(svgNS,"svg"),defs=document.createElementNS(svgNS,"defs"),filter=document.createElementNS(svgNS,"filter"),matrix=document.createElementNS(svgNS,"feColorMatrix");svg.setAttribute("aria-hidden","true");svg.setAttribute("width","0");svg.setAttribute("height","0");svg.style.position="absolute";filter.id="pdfPaletteFilter";filter.setAttribute("color-interpolation-filters","sRGB");matrix.setAttribute("type","matrix");filter.append(matrix);defs.append(filter);svg.append(defs);dialog.append(svg);
 input.type="text";input.inputMode="numeric";input.pattern="[0-9]+";input.autocomplete="off";input.setAttribute("aria-label",w(2));status.setAttribute("role","status");status.setAttribute("aria-live","polite");dialog.setAttribute("aria-label","PDF");
 head.append(closeButton,name);form.append(input,total,submit);const colorSwitch=createDocumentColorSwitch({dialog,format:"pdf",record});bar.append(form,colorSwitch.element);stage.append(pageHost);dialog.append(head,status,stage,bar);document.body.append(dialog);
 let session=0,revision=0,task=null,doc=null,renderTask=null,activePage=null,canvas=null,target=1,displayed=0,zoom=1,key="",rendering=false,queued=false,resizeTimer=0;
 let px=0,py=0,baseWidth=0,baseHeight=0,renderZoom=1,tapTimer=0,lastTap=null,gesture=null,pinch=null,wheelTimer=0;const points=new Map();
 function back(){close()}
 function labels(){colorSwitch.labels();closeButton.title=t("close");closeButton.setAttribute("aria-label",t("close"));submit.textContent=w(3);submit.title=w(3);submit.setAttribute("aria-label",w(3));input.setAttribute("aria-label",w(2));pageTotal()}
 function updatePalette(){const css=getComputedStyle(document.documentElement),bg=paletteRGB(css.getPropertyValue("--bg"),[24,24,24]),fg=paletteRGB(css.getPropertyValue("--text"),[255,255,255]);matrix.setAttribute("values",paletteMatrix(bg,fg).join(" "))}
 function pageTotal(){const n=doc?.numPages||"—";total.textContent=(totals[document.documentElement.lang]||totals.en).replace("{n}",String(n))}
 function paint(){if(!canvas||!baseWidth)return;const w=baseWidth*zoom,h=baseHeight*zoom,sw=stage.clientWidth,sh=stage.clientHeight;px=w<=sw?(sw-w)/2:Math.max(sw-w,Math.min(0,px));py=h<=sh?0:Math.max(sh-h,Math.min(0,py));canvas.style.transform="translate("+px+"px,"+py+"px) scale("+(zoom/renderZoom)+")"}
 function local(x,y){const r=stage.getBoundingClientRect();return {x:x-r.left,y:y-r.top}}
 function zoomAt(z,a,b=a){const next=Math.max(C.minZoom,Math.min(C.maxZoom,z));px=anchoredPan(px,zoom,next,a.x,b.x);py=anchoredPan(py,zoom,next,a.y,b.y);zoom=next;paint()}
 function clearTap(){clearTimeout(tapTimer);tapTimer=0;lastTap=null}
 function resetGesture(){clearTap();clearTimeout(wheelTimer);points.clear();gesture=pinch=null}
 function pair(){const [a,b]=points.values();return {distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),center:local((a.x+b.x)/2,(a.y+b.y)/2)}}
 stage.onpointerdown=e=>{if(!doc||!canvas||points.size>=2||e.button!==0)return;try{stage.setPointerCapture(e.pointerId)}catch{}points.set(e.pointerId,{x:e.clientX,y:e.clientY});if(points.size===2){clearTap();gesture=null;pinch=pair()}else gesture={x:e.clientX,y:e.clientY,moved:false,multi:false}};
 stage.onpointermove=e=>{const old=points.get(e.pointerId);if(!old)return;points.set(e.pointerId,{x:e.clientX,y:e.clientY});if(points.size===2){const next=pair();if(pinch)zoomAt(zoom*next.distance/pinch.distance,pinch.center,next.center);pinch=next;return}if(!gesture)return;if(Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>8){gesture.moved=true;clearTap()}if(gesture.moved){px+=e.clientX-old.x;py+=e.clientY-old.y;paint()}};
 function finish(e,cancel=false){if(!points.has(e.pointerId))return;points.delete(e.pointerId);if(pinch){pinch=null;const p=points.values().next().value;gesture=p?{...p,moved:true,multi:true}:null;if(!p)queue();return}if(points.size)return;const g=gesture;gesture=null;if(!g)return;if(cancel||g.moved||g.multi){clearTap();if(zoom!==renderZoom)queue();return}const x=e.clientX,y=e.clientY,now=performance.now();if(lastTap&&now-lastTap.time<300&&Math.hypot(x-lastTap.x,y-lastTap.y)<32){clearTap();zoomAt(zoom>1?1:2,local(x,y));queue();return}clearTap();lastTap={x,y,time:now};tapTimer=setTimeout(()=>{lastTap=null;tapTimer=0;const r=canvas?.getBoundingClientRect();if(r&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)go(target+tapDirection(x,r.left,r.width))},300)}
 stage.onpointerup=e=>finish(e);stage.onpointercancel=e=>finish(e,true);stage.onlostpointercapture=e=>finish(e,true);
 stage.onwheel=e=>{if(!doc||!canvas)return;e.preventDefault();clearTap();const dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?stage.clientHeight:1);if(dy){zoomAt(zoom*Math.exp(-dy*.002),local(e.clientX,e.clientY));clearTimeout(wheelTimer);wheelTimer=setTimeout(queue,120)}};
 

 function controls(){const n=doc?.numPages||0;input.disabled=submit.disabled=!n;pageTotal();input.value=String(target)}
 function readPosition(){try{const n=JSON.parse(localStorage.getItem(C.positionKey+"."+key)||"null");return pageNumber(n,doc.numPages)||1}catch{return 1}}
 function savePosition(){if(!displayed||!key)return;try{localStorage.setItem(C.positionKey+"."+key,JSON.stringify(displayed))}catch{}}
 function releaseCanvas(){if(canvas){canvas.width=canvas.height=0;canvas.remove();canvas=null}activePage?.cleanup();activePage=null;pageHost.replaceChildren()}
 function close(){resetGesture();session++;revision++;clearTimeout(resizeTimer);queued=false;renderTask?.cancel();renderTask=null;releaseCanvas();const old=task;task=null;doc=null;displayed=0;key="";if(old)void old.destroy().catch(()=>{});if(dialog.open)dialog.close()}
 function jump(){const n=pageNumber(input.value,doc?.numPages||0);if(n===null){status.textContent=w(10);return}go(n);input.blur()}
 form.onsubmit=e=>{e.preventDefault();jump()};
 function go(n){if(pageNumber(n,doc?.numPages||0)===null)return;clearTap();if(n!==target){px=py=0;zoom=1}target=n;controls();queue()}
 function queue(){if(!doc||!dialog.open)return;revision++;queued=true;renderTask?.cancel();if(!rendering)void pump()}
 async function pump(){rendering=true;try{while(queued&&doc&&dialog.open){queued=false;const token=session,rev=revision,pdf=doc,n=target,z=zoom;let p=null,job=null,draw=null;if(!canvas)status.textContent=w(8);else status.textContent="";try{p=await pdf.getPage(n);if(token!==session||rev!==revision)continue;const natural=p.getViewport({scale:1}),baseScale=Math.max(1,stage.clientWidth-16)/natural.width,viewport=p.getViewport({scale:baseScale*z}),size=rasterSize(viewport.width,viewport.height,globalThis.devicePixelRatio||1);draw=el("canvas");draw.width=size.width;draw.height=size.height;draw.style.width=viewport.width+"px";draw.style.height=viewport.height+"px";const ctx=draw.getContext("2d",{alpha:false});job=p.render({canvasContext:ctx,canvas:draw,viewport,background:"#ffffff",transform:[size.width/viewport.width,0,0,size.height/viewport.height,0,0]});renderTask=job;await job.promise;if(token!==session||rev!==revision)continue;const oldCanvas=canvas,oldPage=activePage;baseWidth=natural.width*baseScale;baseHeight=natural.height*baseScale;renderZoom=z;canvas=draw;activePage=p;paint();pageHost.replaceChildren(draw);if(oldCanvas){oldCanvas.width=oldCanvas.height=0}if(oldPage&&oldPage!==p)oldPage.cleanup();displayed=n;savePosition();status.textContent="";record("ui","workspace_pdf_page",{page:n})}catch(error){if(token===session&&rev===revision&&error?.name!=="RenderingCancelledException"){status.textContent=w(9);record("error","workspace_pdf_render",{ok:false})}}finally{if(renderTask===job)renderTask=null;if(p&&p!==activePage)p.cleanup();if(draw&&draw!==canvas){draw.width=draw.height=0}}}}finally{rendering=false;if(queued&&doc&&dialog.open)void pump()}}
 async function open({name:filename,key:positionKey,getFile}){close();const token=session;key=positionKey;target=1;zoom=1;px=py=0;baseWidth=baseHeight=0;renderZoom=1;displayed=0;name.textContent=filename;colorSwitch.restore();labels();updatePalette();controls();status.textContent=w(7);dialog.showModal();try{const [lib,file]=await Promise.all([engine(),getFile()]);if(token!==session)return;let transport;class LocalRange extends lib.PDFDataRangeTransport{requestDataRange(begin,end){file.slice(begin,end).arrayBuffer().then(buffer=>{if(token===session)this.onDataRange(begin,new Uint8Array(buffer))}).catch(()=>{if(token===session){status.textContent=w(9);void task?.destroy().catch(()=>{})}})}}transport=new LocalRange(file.size,new Uint8Array(0),false);task=lib.getDocument({range:transport,rangeChunkSize:C.rangeChunkBytes,disableStream:true,disableAutoFetch:true,isEvalSupported:false,enableXfa:false,cMapUrl:cdn+"cmaps/",cMapPacked:true,standardFontDataUrl:cdn+"standard_fonts/",wasmUrl:cdn+"wasm/",iccUrl:cdn+"iccs/"});task.onPassword=(update,reason)=>{if(token!==session)return;const password=window.prompt(w(reason===lib.PasswordResponses.INCORRECT_PASSWORD?12:11));if(password===null){close();return}update(password)};const loaded=await task.promise;if(token!==session)return;doc=loaded;record("storage","workspace_pdf_open",{ok:true,pages:doc.numPages});go(readPosition())}catch{if(token===session){status.textContent=w(9);record("error","workspace_pdf_open",{ok:false})}}}
 dialog.addEventListener("close",()=>{if(!dialog.open&&task)close()});
 dialog.addEventListener("cancel",e=>{e.preventDefault();back()});
 dialog.addEventListener("keydown",e=>{if(e.target===input||!doc||e.target.closest("button"))return;if(e.key==="ArrowLeft"||e.key==="PageUp"){e.preventDefault();go(target-1)}else if(e.key==="ArrowRight"||e.key==="PageDown"){e.preventDefault();go(target+1)}});
 window.addEventListener("resize",()=>{if(!dialog.open||!doc)return;clearTimeout(resizeTimer);resizeTimer=setTimeout(queue,120)});
 document.addEventListener("localechange",labels);document.addEventListener("palettechange",()=>{if(dialog.open)updatePalette()});
 return {open,close,get opened(){return dialog.open}};
}
