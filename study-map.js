import {createFrozenProgress} from "./repository-move-ui.js?v=0157";
import {perf} from "./performance-monitor.js?v=0157";
import {downloadFilename} from "./download-filename.js?v=0157";
import {CORE} from "./linkcore.js?v=0157";
import {words,limits as C,zoomAt,arrange,isAttachment,attachmentFiles,nodePosition} from "./study-model.js?v=0157";
import {mapTools,nodeType,selectionPages,multiPages,toolbarBack,fileTools} from "./study-toolbar.js?v=0157";
import {selectDescendants} from "./study-selection.js?v=0157";
import {fileIcon} from "./workspace.js?v=0157";
import {editableTextName} from "./text-piece-document.js?v=0157";
import {beginInteraction,finishInteraction,observeFrame,readRateKBps} from "./foreground-performance.js?v=0157";
const element=(tag,cls="")=>Object.assign(document.createElement(tag),{className:cls});
const events={attachment:"learning.attachment.create",view:"learning.attachment.view",download:"learning.attachment.download",add:"learning.node.create",copy:"learning.node.copy",remove:"learning.node.delete",rename:"learning.node.rename",move:"learning.node.move",link:"learning.node.link",layout:"learning.map.arrange",undo:"learning.map.undo"};
const midpoint=([a,b=a])=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const distance=([a,b=a])=>Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]));
const toolIcons={
 studyFit:'<path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5"/><rect x="7" y="8" width="10" height="8" rx="1.5"/>',
 studyArrange:'<path d="m12 2 4 4-4 4-4-4z M12 10v6 M4 16v-1.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2V16"/><circle cx="4" cy="18.5" r="2.25"/><circle cx="12" cy="18.5" r="2.25"/><circle cx="20" cy="18.5" r="2.25"/>',
 studyUndo:'<path d="M9 5 3 11l6 6M3 11h12a6 6 0 0 1 6 6v2"/>',
 studyGrid:'<circle cx="5" cy="5" r="1.2"/><circle cx="12" cy="5" r="1.2"/><circle cx="19" cy="5" r="1.2"/><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/><circle cx="5" cy="19" r="1.2"/><circle cx="12" cy="19" r="1.2"/><circle cx="19" cy="19" r="1.2"/>',
 studyCurve:'<circle cx="4" cy="19" r="2"/><circle cx="20" cy="5" r="2"/><path d="M6 19C19 19 5 5 18 5"/>',
 studyCanvasSettings:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 8h10M7 16h10"/><circle cx="10" cy="8" r="2" fill="var(--hover)"/><circle cx="15" cy="16" r="2" fill="var(--hover)"/>',
 studyNodeActions:'<path d="M12 3l4 4-4 4-4-4zM12 11v5M4 18v-2h16v2M12 16v2"/><circle cx="4" cy="20" r="2"/><circle cx="12" cy="20" r="2"/><circle cx="20" cy="20" r="2"/>',
 studyMapFiles:'<path d="M3 6V4h7l3 3h8v13H3z"/>',
 studyToolbarBack:'<path d="M19 12H5m7-7-7 7 7 7"/>',
 studyCreateGroup:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
 studyManageGroup:'<path d="M4 7h16M4 12h16M4 17h16M8 5v4M15 10v4M10 15v4"/>',
 studyStructureGroup:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><path d="M10 6.5h7.5V14"/>',
 studyFileGroup:'<path d="M8 3h8l4 4v14H8zM16 3v5h4M4 7v14"/>',
 studyChild:'<path d="M3 5h7v6H3zM14 14h7v6h-7zM6 11v6h8"/>',
 studyAttachment:'<path d="M5 3h9l5 5v13H5zM14 3v5h5M12 11v6m-3-3h6"/>',
 studyPeer:'<path d="M3 8h7v8H3zM14 8h7v8h-7zM10 12h4"/>',
 studyRename:'<path d="M4 5h16M12 5v14M8 19h8"/>',
 studyCopy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M3 16V3h13"/>',
 studyDelete:'<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>',
 studyMove:'<path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/>',
 studyLink:'<path d="M10 7l2-2a5 5 0 0 1 7 7l-3 3M14 17l-2 2a5 5 0 0 1-7-7l3-3M9 15l6-6"/>',
 ws_view:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
 ws_download:'<path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5"/>',
 ws_edit:'<path d="m14 5 5 5M4 20l5-1L20 8l-5-5L4 14z"/>',
 studyFileDetails:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
 studyAddFiles:'<path d="M12 4v16M4 12h16"/>',
 studyMapImport:'<path d="M3 7V5h6l3 3h9v12H3zM7 14h10m-4-4 4 4-4 4"/>',
 studyMapExport:'<path d="M3 7V5h6l3 3h9v12H3zM17 14H7m4-4-4 4 4 4"/>',
 studyPickNode:'<path d="M4 3l15 10-7 1-3 7z"/>',
 studySingleSelect:'<path d="M4 3l15 10-7 1-3 7z"/>',
 studyMultiSelect:'<rect x="3" y="4" width="7" height="7" rx="1"/><rect x="14" y="4" width="7" height="7" rx="1"/><path d="m4 17 3 3 5-6"/>',
 studySelectAll:'<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="m4 7 2 2 4-5m4 13 2 2 4-5"/>',
 studySelectDescendants:'<rect x="9" y="2" width="6" height="6" rx="1"/><path d="M12 8v5M5 13h14M5 13v4M19 13v4"/><path d="m2 20 2 2 4-5"/>',
 studyMultiActions:'<path d="M4 7h16M4 12h16M4 17h16M8 5v4M15 10v4M10 15v4"/>',
 studyBatchMove:'<path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/>',
 studyBatchDelete:'<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>',
 studyClearSelection:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m7 7 10 10M17 7 7 17"/>',
 studyDragNode:'<path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3"/>',
 studyTarget:'<circle cx="12" cy="12" r="8"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>' 
};
export function mountMap({store,t:translate,record,editNode,deleteNode,fail,list,chat,active,allowDelete,viewAttachment,mountTarget=()=>document.querySelector(".awChatScroll[data-mounted]")||document.body}){
 // Study labels come from the same release as the toolbar, even if a cached host translator lacks the key.
 const t=key=>Object.hasOwn(words,key)?(words[key][CORE.languages.indexOf(document.documentElement.lang)]??words[key][CORE.languages.indexOf(CORE.fallback)]):translate(key);
 const start=performance.now(),chainId=crypto.randomUUID(),key="study.view."+store.key;
 const host=element("section"),board=element("div","studyBoard"),canvas=element("canvas"),layer=element("div","studyLayer"),info=element("div","studyInfo"),scale=element("div","studyScale");
 host.id="studyMap";const bar=element("div","studyTools wsComposerActionMenu");
 bar.setAttribute("role","group");
 const mini=element("div","studyNodeProgress"),miniHead=element("div","studyNodeProgressHead"),miniTitle=element("strong"),miniValue=element("span"),miniDetail=element("div","studyNodeProgressDetail"),miniStage=element("span"),miniName=element("span"),miniBar=element("progress");mini.hidden=true;mini.setAttribute("role","status");mini.setAttribute("aria-live","polite");miniBar.max=100;miniHead.append(miniTitle,miniValue);miniDetail.append(miniStage,miniName);mini.append(miniHead,miniDetail,miniBar);
 board.append(canvas,layer,info,scale,mini);host.append(board,bar);mountTarget().append(host);
 const ctx=canvas.getContext("2d"),buttons=new Map(),points=new Map(),header=document.querySelector("header");
 const v={s:1,x:0,y:0,grid:true,curve:false};
 let restored=false,surface=null;
 const inDock=()=>!!host.closest(".awChatScroll[data-mounted]");
 try{
  const saved=JSON.parse(localStorage.getItem(key));
  if(saved){for(const k of ["grid","curve"])if(typeof saved[k]==="boolean")v[k]=saved[k];if([saved.x,saved.y,saved.s].every(Number.isFinite)&&saved.s>=C.min&&saved.s<=C.max){Object.assign(v,{x:saved.x,y:saved.y,s:saved.s});restored=true}}
 }catch{}
 let w,h,rect,frame,gesture,wheelTimer,busy=false,verifying=false,armed=null,undo=null,disposed=false,ink,movePreview=null;
 const trace=(event,extra={})=>record(extra.ok===false?"error":"ui",event,{chainId,repositoryId:store.graph.nodes[0].id,repositoryType:"LEARNING",...extra,durationMs:extra.durationMs===undefined?undefined:Math.round(extra.durationMs)});
 const save=()=>{if(surface===null)return;try{
  if(surface){const previous=JSON.parse(localStorage.getItem(key))||{};localStorage.setItem(key,JSON.stringify({...previous,grid:v.grid,curve:v.curve}))}
  else localStorage.setItem(key,JSON.stringify(v));
 }catch{trace("learning.map.restore",{ok:false})}};
 let formatLocale="",formatter,sizeFormatter;
 function formats(){const locale=document.documentElement.lang;if(locale!==formatLocale||!formatter){formatLocale=locale;formatter=new Intl.NumberFormat(locale,{style:"percent"});sizeFormatter=new Intl.NumberFormat(locale,{maximumFractionDigits:2})}}
 const percent=()=>{formats();return formatter.format(v.s)};
 let preview=null,miniTimer,miniActive=false;
 function nodeProgress(op,name,keys){
  clearTimeout(miniTimer);miniActive=true;mini.hidden=false;mini.dataset.state="working";miniBar.hidden=false;miniName.textContent=name;let step=-1;const deleting=op==="remove",title=deleting?"studyNodeDeleting":"studyNodeCreating";localize(miniTitle,title);miniBar.dataset.label=title;miniBar.setAttribute("aria-label",t(title));
  const update=i=>{if(disposed||i<step)return;step=i;miniBar.value=Math.round(100*Math.min(i,keys.length)/keys.length);miniValue.textContent=new Intl.NumberFormat(document.documentElement.lang,{style:"percent"}).format(miniBar.value/100);localize(miniStage,keys[Math.min(i,keys.length-1)]);trace(events[op],{phase:"progress",stage:i,progress:miniBar.value})};update(0);
  return {update,finish(ok){miniActive=false;if(disposed)return;if(ok)update(keys.length);mini.dataset.state=ok?"complete":"failed";localize(miniTitle,ok?(deleting?"studyNodeDeleted":"studyNodeCreated"):(deleting?"studyNodeDeleteFailed":"studyNodeCreateFailed"));miniValue.textContent=ok?"✓":"!";miniStage.textContent="";delete miniStage.dataset.t;delete miniStage.dataset.studyT;miniBar.hidden=true;miniTimer=setTimeout(()=>{mini.hidden=true},ok?C.nodeNoticeSuccessMs:C.nodeNoticeFailureMs)}};
 }
 function createNode(op,input,parent,files=null){
  const id=files?"att_"+crypto.randomUUID():"pending_"+crypto.randomUUID(),name=input.name.trim();
  const refs=files?.map(f=>({id:"att_"+crypto.randomUUID(),name:f.name,size:f.size,mime:f.type||"application/octet-stream"}));
  const node={id,parent,...nodePosition(store.graph.nodes,parent,!!files),...(files?{kind:"attachment",name,size:refs.reduce((n,f)=>n+f.size,0),mime:refs.length===1?refs[0].mime:"application/octet-stream",files:refs}:{})};
  return run(op,progress=>files?writeAttachment(files,()=>store.addAttachment(files,parent,progress,name)):store.add(input,parent,progress),true,{row:{...node,name},graph:{...store.graph,nodes:[...store.graph.nodes,node]},pendingId:id,creating:true},{name,keys:files?["studyNodePrepare","studyStageSave","studyNodePersist"]:["studyNodePrepare","studyStageCreate","studyStageRepo","studyNodePersist"]});
 }
 const byId=id=>preview?.row?.id===id?preview.row:store.rows.get(id);
 const dims=n=>n.kind==="attachment"?[C.attachmentWidth,C.attachmentHeight]:[C.width,C.height];
 const sizeLabel=n=>{formats();return sizeFormatter.format(n>=1048576?n/1048576:n/1024)+(n>=1048576?" MB":" KB")};
 const sizeFormatterText=n=>{formats();return sizeFormatter.format(n)};
 function stackIcon(){const e=element("span","studyAttachmentStack");e.style.setProperty("--study-stack-width",C.attachmentStackWidthPx+"px");e.style.setProperty("--study-stack-height",C.attachmentStackHeightPx+"px");e.innerHTML='<svg viewBox="0 0 35 40" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="9" y="2" width="23" height="30" rx="3" fill="var(--hover)"/><rect x="5" y="6" width="23" height="30" rx="3" fill="var(--surface)"/><rect x="1" y="10" width="23" height="28" rx="3" fill="var(--surface)"/><path d="M7 18h11M7 23h11M7 28h8"/></svg>';return e}
 const localize=(el,key)=>{if(Object.hasOwn(words,key)){delete el.dataset.t;el.dataset.studyT=key}else{delete el.dataset.studyT;el.dataset.t=key}el.textContent=t(key);return el};
 function draw(){
  frame=0;if(disposed||host.hidden||!w||!h)return;
  const drawStarted=performance.now();
  const {nodes,links}=preview?.graph||store.graph;
  const index=new Map(),visible=new Set(),s=v.s;
  layer.style.transform="translate("+v.x+"px,"+v.y+"px) scale("+s+")";
  ctx.clearRect(0,0,w,h);ctx.strokeStyle=ink;ctx.lineWidth=1.5;
  board.classList.toggle("grid",v.grid);
  if(menuNode&&!byId(menuNode))setToolbar("main",null,"removed");
  for(const id of multiSelected)if(!byId(id))multiSelected.delete(id);
  paintTools();
  const zoomLabel=percent();if(scale.textContent!==zoomLabel)scale.textContent=zoomLabel;
  const selectedNode=menuNode?store.graph.nodes.find(n=>n.id===menuNode):null;
   const infoLabel=armed?t(armed.link?"studyTarget":"studyDragNode")+"\n"+(byId(menuNode)?.name??""):selectedNode?(byId(menuNode)?.name??"")+"\n"+t({root:"studyRootType",chat:"studyChatType",attachment:"studyAttachmentType"}[nodeType(selectedNode)]):toolbarPage==="pick"||toolbarPage==="single"?t("studyPickNode"):toolbarPage.startsWith("multi")?t("studyMultiSelect")+" · "+multiSelected.size:byId(nodes[0].id).name+"\n"+t("studyNodes")+" · "+nodes.length+(verifying?"\n"+t("studyStageVerifyRepo"):"");
  if(info.textContent!==infoLabel)info.textContent=infoLabel;
  for(const n of nodes){
   const pos=movePreview?.positions?.get(n.id)||(movePreview?.id===n.id?movePreview:n);
   const x=pos.x*s+v.x,y=pos.y*s+v.y;
   index.set(n.id,[x,y]);
   const [nw,nh]=dims(n);
   if(x< -nw*s||x>w+nw*s||y< -nh*s||y>h+nh*s)continue;
   visible.add(n.id);
   let b=buttons.get(n.id);
   if(!b){
    b=element("button");b.dataset.node=n.id;if(!n.parent)b.dataset.root="";
    b.style.width=nw+"px";b.style.height=nh+"px";
    if(n.kind==="attachment")b.classList.add("studyAttachment");
    b.onclick=e=>{if(e.detail===0)select(n.id)};

    b.onkeydown=e=>{
     if(e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10")){
      e.preventDefault();select(n.id,true,b.getBoundingClientRect());
     }
    };
    layer.append(b);buttons.set(n.id,b);
   }
   const pressed=String(menuNode===n.id||multiSelected.has(n.id));if(b.getAttribute("aria-pressed")!==pressed)b.setAttribute("aria-pressed",pressed);
   const pending=preview?.pendingId===n.id||preview?.removedId===n.id;
   if(b.disabled!==pending)b.disabled=pending;
   const creating=pending&&!!preview?.creating;
   if(b.classList.contains("studyNodePending")!==pending)b.classList.toggle("studyNodePending",pending);
   if(b.classList.contains("studyNodeCreating")!==creating)b.classList.toggle("studyNodeCreating",creating);
   const name=byId(n.id).name,signature=n.kind==="attachment"?JSON.stringify([name,n.size,n.files?.length??1,n.files?.[0]?.name,document.documentElement.lang]):name;
   if(b.nodeSignature!==signature){b.nodeSignature=signature;
    b.title=name;
    if(isAttachment(n)){
     const info=element("span","wsFileInfo"),label=element("span","wsFileName"),size=element("small","studyAttachmentSize");
     const refs=attachmentFiles(n);label.textContent=name;size.textContent=refs.length===1?sizeLabel(n.size):sizeFormatterText(refs.length)+" "+t("studyFiles")+" · "+sizeLabel(n.size);info.append(label,size);b.replaceChildren(refs.length===1?fileIcon(refs[0].name):stackIcon(),info);
    }else b.textContent=name;
   }
   if(b.worldX!==pos.x||b.worldY!==pos.y){
    b.worldX=pos.x;b.worldY=pos.y;
    b.style.transform="translate("+(pos.x-nw/2)+"px,"+(pos.y-nh/2)+"px)";
   }
  }
  for(const [id,b] of buttons)if(!visible.has(id)){b.remove();buttons.delete(id)}
  function line(a,b){
   const [x,y]=index.get(a),[u,z]=index.get(b);
   if(Math.max(x,u)<0||Math.min(x,u)>w||Math.max(y,z)<0||Math.min(y,z)>h)return;
   ctx.moveTo(x,y);
   if(v.curve)ctx.bezierCurveTo(x,(y+z)/2,u,(y+z)/2,u,z);else ctx.lineTo(u,z);
  }
  ctx.setLineDash([]);ctx.beginPath();for(const n of nodes)if(n.parent)line(n.parent,n.id);ctx.stroke();
  ctx.setLineDash([5,5]);ctx.beginPath();for(const [a,b] of links)line(a,b);ctx.stroke();
  perf.observe("mapRenderMs",performance.now()-drawStarted);
  if(gesture){
   const now=performance.now();
   if(gesture.last&&gesture.samples.length<C.samples)gesture.samples.push(now-gesture.last);
   gesture.last=now;
  }
 }
 function queue(){if(!disposed&&!host.hidden&&!frame)frame=requestAnimationFrame(draw)}
 function center(fit){
  if(!w||!h)return;
  const {nodes}=preview?.graph||store.graph;
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const n of nodes){const [nw,nh]=dims(n);left=Math.min(left,n.x-nw/2);right=Math.max(right,n.x+nw/2);top=Math.min(top,n.y-nh/2);bottom=Math.max(bottom,n.y+nh/2)}
  v.s=fit?Math.max(C.min,Math.min(1,(w-C.margin)/(right-left),(h-C.margin)/(bottom-top))):1;
  v.x=(w-(left+right)*v.s)/2;v.y=(h-(top+bottom)*v.s)/2;cancelAnimationFrame(frame);frame=0;draw();save();
 }
 function revealNode(n){
  const [nw,nh]=dims(n);
  const outside=()=>{const x=n.x*v.s+v.x,y=n.y*v.s+v.y;return x-nw*v.s/2<0||x+nw*v.s/2>w||y-nh*v.s/2<0||y+nh*v.s/2>h};
  if(outside())center(true);
  if(outside()){v.x=w/2-n.x*v.s;v.y=h/2-n.y*v.s;save();queue()}
 }
 function resize(){
  if(host.hidden||disposed)return;
  host.style.setProperty("--study-top",header.getBoundingClientRect().bottom+"px");
  const next=board.getBoundingClientRect();if(!next.width||!next.height)return;
  const dock=inDock(),first=surface===null,changed=!first&&surface!==dock;
  if(!first&&!changed&&w>0&&h>0){v.x+=(next.width-w)/2;v.y+=(next.height-h)/2}
  rect=next;w=rect.width;h=rect.height;surface=dock;
  // A stored desktop camera is not valid for the narrow sidebar. Fit exactly
  // once when entering a new presentation, after its actual bounds exist.
  if(changed||first&&(dock||!restored)){const began=performance.now();center(true);trace("learning.map.initial_fit",{dock,width:Math.round(w),height:Math.round(h),durationMs:performance.now()-began})}
  const d=Math.min(devicePixelRatio,CORE.performance.foreground.mapCanvasDprMax);
  if(canvas.width!==Math.floor(w*d)||canvas.height!==Math.floor(h*d)){
   canvas.width=w*d;canvas.height=h*d;
   canvas.style.width=w+"px";canvas.style.height=h+"px";
  }
  ctx.setTransform(d,0,0,d,0,0);
  ink=getComputedStyle(board).getPropertyValue("--border").trim()||getComputedStyle(board).color;queue();
 }
 let unlockTimer,refreshId=0,menuNode=null,toolbarPage="main",readyAt=0,toolSignature="";
 const multiSelected=new Set();
 const close=()=>setToolbar("main",null,"exit");
 function selectionTrace(from,before,reason,started){
  if(from===toolbarPage&&before===multiSelected.size)return;
  trace("learning.selection.transition",{from,to:toolbarPage,reason,selectionCountBefore:before,selectionCountAfter:multiSelected.size,durationMs:performance.now()-started});
 }
 function setToolbar(page,id=menuNode,reason="menu"){
  const from=toolbarPage,before=multiSelected.size,started=performance.now();
  if(!multiPages.has(page)||!multiPages.has(from))multiSelected.clear();
  if(multiPages.has(page))id=null;
  if(id!==menuNode||page==="main"){clearTimeout(unlockTimer);readyAt=0}
  toolbarPage=page;menuNode=id;armed=null;
  if(!disposed){paintTools();queue()}
  selectionTrace(from,before,reason,started);
 }
 function backToolbar(){const previous=toolbarBack(toolbarPage);if(!previous)return false;
  setToolbar(previous,previous==="main"||previous==="pick"?null:menuNode);return true;
 }
 function chooseNode(id){
  if(busy||verifying||!active()||!store.graph.nodes.some(n=>n.id===id))return;
  setToolbar("node",id,"single");clearTimeout(unlockTimer);
  readyAt=performance.now()+CORE.workspace.contextActivationDelayMs;
  paintTools();queue();
  function unlock(){const remaining=readyAt-performance.now();if(remaining>0){unlockTimer=setTimeout(unlock,Math.ceil(remaining));return}paintTools()}
  unlockTimer=setTimeout(unlock,CORE.workspace.contextActivationDelayMs);
  trace("learning.node.menu",{placement:"toolbar",nodeId:id,durationMs:0});
 }
 async function run(op,fn,form=false,pending=null,progressSpec=null){
  if(busy||verifying||!active()){if(form)throw Error("failed");return}
  const previousIds=progressSpec&&op!=="remove"?new Set(store.graph.nodes.map(n=>n.id)):null;
  refreshId++;busy=true;paintTools();const began=performance.now();let progress=null,ok=false;
  try{
   if(pending){
    preview=pending;host.setAttribute("aria-busy","true");if(pending.creating){const n=pending.graph.nodes.find(n=>n.id===pending.pendingId);if(n)revealNode(n)}queue();
   }
   if(progressSpec)progress=nodeProgress(op,progressSpec.name,progressSpec.keys);
   await fn(progress?.update);if(disposed)return;
   if(op!=="layout")undo=null;
   if(previousIds){
    preview=null;
    const n=store.graph.nodes.find(n=>!previousIds.has(n.id));
    if(n)revealNode(n);
   }
   ok=true;trace(events[op],{ok:true,durationMs:performance.now()-began});queue();
  }catch(e){
   trace(events[op],{ok:false});
   if(form)throw e;
   if(!disposed&&op==="remove"&&e.message!=="studyConflict"&&store.graph.nodes.some(n=>n.id===pending.removedId)){
    return;
   }
   if(!disposed)fail(e.message==="studyConflict"?e.message:"failed");
  }
  finally{
   if(pending){preview=null;host.removeAttribute("aria-busy");if(!disposed)queue()}
   busy=false;progress?.finish(ok);if(!disposed)queue();
  }
 }
 function remove(id){
  return run("remove",async progress=>{const result=await store.remove(id,progress);if(result?.cleanupFailed)trace(C.attachmentEvents.cleanup,{ok:false,count:result.cleanupFailed})},false,{removedId:id,row:byId(id),graph:store.graph},{name:byId(id).name,keys:["studyNodePrepare","studyNodeRemoveLinks","studyStageView"]});
 }
 function renameNode(id,input){
  const row={...byId(id),name:input.name.trim()};
  return run("rename",()=>store.rename(id,input),true,{row});
 }
 function change(op,fn){
  const next=structuredClone(store.graph);fn(next);
  return run(op,()=>store.commit(next),false,{graph:next});
 }
 function select(id,actions=false){
  if(busy||verifying||!active())return;
  const n=store.graph.nodes.find(n=>n.id===id),row=byId(id);if(!n||!row)return;
  if(actions){chooseNode(id);return}
  if(armed?.link){
   const a=armed.link;setToolbar("structure");
   if(a!==id)void change("link",g=>{
    const i=g.links.findIndex(pair=>pair.includes(a)&&pair.includes(id));
    if(i<0)g.links.push([a,id]);else g.links.splice(i,1);
   });
   return;
  }
   if(multiPages.has(toolbarPage)){const before=multiSelected.size,started=performance.now();if(multiSelected.has(id))multiSelected.delete(id);else multiSelected.add(id);paintTools();queue();selectionTrace(toolbarPage,before,"toggle",started);return}
   if(selectionPages.has(toolbarPage)||toolbarPage==="move"){chooseNode(id);return}
  if(isAttachment(n)){attachmentDirectory(n);return}
  trace("learning.chat.open",{nodeId:id});chat(row,chainId);
 }
 function nodeAction(key){
  const id=menuNode,n=store.graph.nodes.find(n=>n.id===id),row=byId(id);
  if(!n||!row||!mapTools(toolbarPage,nodeType(n)).includes(key))return;
  const attachment=isAttachment(n);
  const ask=(key,parent)=>{
   const op=key==="studyRename"?"rename":key==="studyCopy"?"copy":"add";
   editNode({key,row,scope:attachment||n.parent?store.scope:null,submit:input=>
    op==="rename"?renameNode(id,input):createNode(op,input,parent)});
  };
  switch(key){
   case "studyChild":return ask(key,id);
   case "studyAttachment":return attachmentForm(n,false);
   case "studyPeer":return n.parent&&!attachment&&ask(key,n.parent);
   case "studyRename":return attachment?attachmentForm(n,true):ask(key,n.parent);
   case "studyCopy":return !attachment&&ask(key,n.parent||id);
   case "studyMove":setToolbar("move");armed={move:id};queue();return;
   case "studyLink":setToolbar("link");armed={link:id};queue();return;
   case "studyDelete":if(n.parent&&allowDelete())deleteNode(row,store.graph.nodes.filter(m=>m.parent===id).length,()=>remove(id));return;
   case "ws_view":return attachment&&attachmentDirectory(n);
   case "ws_download":return attachment&&void attachmentAction(n,true);
   case "studyAddFiles":return attachment&&attachmentDirectory(n,true);
  }
 }
 const attachmentDialogs=new Set();
 function refreshLabels(){for(const root of [host,...attachmentDialogs])for(const el of root.querySelectorAll("[data-study-t]"))el.textContent=t(el.dataset.studyT);if(!disposed)paintTools()}
 document.addEventListener("localechange",refreshLabels);
 async function writeAttachment(files,write){const chain=beginInteraction(record,events.attachment),bytes=files.reduce((n,f)=>n+f.size,0);let ok=false;try{const result=await write();ok=true;return result}finally{const durationMs=performance.now()-chain.start;trace(events.attachment,{chainId:chain.chainId,count:files.length,bytes,KBps:ok?readRateKBps(bytes,durationMs):undefined,ok,durationMs});observeFrame(record,chain,()=>active()&&!disposed);finishInteraction(record,chain,ok?"complete":"error")}}
 function modal(title,rawTitle=false){
  const d=element("dialog","studyAttachmentDialog"),head=element("div","dialogHead"),h=element("h2");
  if(rawTitle)h.textContent=title;else localize(h,title);h.id="studyAttachmentTitle-"+crypto.randomUUID();d.setAttribute("aria-labelledby",h.id);head.append(h);d.append(head);
  for(const [key,value] of [["dialog-width",C.attachmentDialogWidthPx+"px"],["list-height",C.attachmentListHeightVh+"dvh"],["input-height",C.attachmentInputHeightPx+"px"],["input-radius",C.attachmentInputRadiusPx+"px"],["remove-size",C.attachmentRemoveSizePx+"px"],["selection-size",C.attachmentSelectionSizePx+"px"],["selection-radius",C.attachmentSelectionRadiusPx+"px"],["action-gap",C.attachmentActionGapPx+"px"]])d.style.setProperty("--study-attachment-"+key,value);
  d.addEventListener("cancel",e=>{if(d.dataset.pending)e.preventDefault()});d.addEventListener("close",()=>{attachmentDialogs.delete(d);d.remove()},{once:true});attachmentDialogs.add(d);document.body.append(d);return {d,h};
 }
 function notice(message){const {d}=modal(message);const b=localize(element("button"),"close");b.onclick=()=>d.close();d.append(b);d.showModal()}
 function archiveError(e){return e.message==="map_archive_cleanup"?"studyMapArchiveCleanup":["archive_limit","artifact_size_limit"].includes(e.code||e.message)?"studyMapArchiveLimit":"studyMapArchiveFailed"}
 // Both archive operations use the same real progress states, palette and footer.
 function archiveProgress(d){
  const panel=element("div","studyArchiveProgress"),status=element("p","studyArchiveStatus"),metrics=element("div","studyArchiveMetrics"),count=element("span"),value=element("span"),track=element("div","studyArchiveTrack"),bar=element("progress");
  status.id="studyArchiveStatus-"+crypto.randomUUID();status.setAttribute("role","status");status.setAttribute("aria-live","polite");bar.setAttribute("aria-labelledby",status.id);
  metrics.append(count,value);track.append(bar);panel.append(status,metrics,track);panel.hidden=true;
  let processed=0,total=0,state="idle";
  function paint(){
   const complete=state==="complete",failed=state==="failed",determinate=complete||state==="processing"&&total>0;
   metrics.hidden=failed||!total&&!complete;track.hidden=failed;
   count.textContent=total?t("studyMapArchiveNodes")+" "+sizeFormatterText(processed)+" / "+sizeFormatterText(total):"";
   formats();value.textContent=determinate?formatter.format(complete?1:processed/total):"";
   if(determinate){bar.max=complete?100:total;bar.value=complete?100:processed}else bar.removeAttribute("value");
   track.toggleAttribute("data-indeterminate",!determinate&&!failed);panel.dataset.state=state;
  }
  function phase(next,key){state=next;panel.hidden=false;if(status.dataset.studyT!==key)localize(status,key);status.setAttribute("role",next==="failed"?"alert":"status");paint()}
  document.addEventListener("localechange",paint);d.addEventListener("close",()=>document.removeEventListener("localechange",paint),{once:true});
  return {panel,start(){processed=total=0;phase("processing","studyMapArchivePreparing")},update(n,max){
   if(!Number.isFinite(n)||!Number.isFinite(max)||max<=0)return;
   total=max;processed=Math.max(0,Math.min(n,max));
   phase(processed===total?"finalizing":"processing",processed===total?"studyMapArchiveFinalizing":"studyMapArchivePreparing");
  },complete(key){processed=total;phase("complete",key)},fail(key){phase("failed",key)},reset(){state="idle";panel.hidden=true;processed=total=0;paint()}};
 }
 // Batch deletion is a sequence of individually committed, recoverable removals.
 // Cancellation stops before the next item, never in the middle of a filesystem write.
 function batchDeleteSelected(){
  if(busy||verifying||!allowDelete()||!multiSelected.size)return;
  const graph=store.graph,ids=new Set([...multiSelected].filter(id=>graph.nodes.some(n=>n.id===id&&n.parent)));
  if(!ids.size){notice("studyBatchDeleteRoot");return}
  const depth=id=>{let count=0,current=graph.nodes.find(n=>n.id===id),seen=new Set();while(current?.parent&&!seen.has(current.id)&&count<=graph.nodes.length){seen.add(current.id);count++;current=graph.nodes.find(n=>n.id===current.parent)}return count};
  const order=[...ids].sort((a,b)=>depth(b)-depth(a));
  const {d}=modal("studyBatchDelete"),body=element("p"),meter=element("progress"),counter=element("p"),foot=element("div","studyArchiveFooter"),cancel=localize(element("button"),"repoCancel"),confirm=localize(element("button"),"studyBatchDelete");
  body.textContent=t("studyBatchDelete")+" · "+order.length;
  meter.max=order.length;meter.value=0;meter.hidden=true;cancel.type=confirm.type="button";foot.append(cancel,confirm);d.append(body,counter,meter,foot);
  let cancelling=false,running=false,completed=0;
  cancel.onclick=()=>{if(!running){d.close();return}cancelling=true;cancel.disabled=true;counter.textContent=t("studyBatchCancelling")};
  confirm.onclick=async()=>{
   if(running||busy||!active())return;
   running=true;busy=true;confirm.disabled=true;meter.hidden=false;d.dataset.pending="true";paintTools();
   let failed=false;
   try{
    for(const id of order){
     if(cancelling||!active()||disposed)break;
     if(!store.graph.nodes.some(n=>n.id===id))continue;
     counter.textContent=t("studyBatchDelete")+" · "+completed+" / "+order.length;
     try{await store.remove(id)}catch(e){
      // A post-commit index failure can reject after physical deletion. Inspect
      // the authoritative graph before classifying this item as incomplete.
      const stillPresent=store.graph.nodes.some(n=>n.id===id);
      if(!stillPresent){completed++;meter.value=completed;multiSelected.delete(id)}
      failed=true;trace("learning.node.batch.delete",{ok:false,nodeId:id,stillPresent});break;
     }
     completed++;meter.value=completed;multiSelected.delete(id);queue();
    }
   }finally{
    running=false;busy=false;delete d.dataset.pending;cancel.disabled=false;confirm.hidden=true;
    counter.textContent=(failed?t("studyBatchFailed"):cancelling?t("studyBatchCancelled"):t("studyBatchComplete"))+" · "+completed+" / "+order.length;
    localize(cancel,"close");if(!disposed){paintTools();queue()}
   }
  };
  d.showModal();
 }
 function importMapZip(){
  if(!toolEnabled("studyMapImport"))return;
  if(typeof store.importArchive!=="function"){notice("studyMapUpdateRequired");return}
  const {d}=modal("studyMapImport"),hint=localize(element("p","studyArchiveHint"),"studyMapImportConfirm"),form=element("form","studyArchiveBody"),input=element("input"),picker=element("div","studyArchivePicker"),choose=element("button","studyArchiveChoose"),chooseText=localize(element("span"),"studyChooseFile"),filename=localize(element("p","studyArchiveFilename"),"studyNoFile"),foot=element("div","studyArchiveFooter"),cancel=localize(element("button"),"repoCancel"),submit=localize(element("button"),"studyMapImport"),progress=archiveProgress(d);
  d.classList.add("studyArchiveDialog");input.type="file";input.accept=".zip,application/zip";input.hidden=true;
  choose.type="button";choose.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+toolIcons.studyMapImport+'</svg>';choose.append(chooseText);
  filename.id="studyArchiveFile-"+crypto.randomUUID();choose.setAttribute("aria-describedby",filename.id);choose.onclick=()=>input.click();
  function selectedFile(){
   const file=input.files?.[0];
   if(file){delete filename.dataset.studyT;delete filename.dataset.t;filename.textContent=file.name+" · "+sizeLabel(file.size);filename.title=file.name}else{localize(filename,"studyNoFile");filename.removeAttribute("title")}
   submit.disabled=!!d.dataset.pending||submit.hidden||!file;
  }
  input.addEventListener("change",()=>{selectedFile();progress.reset()});
  document.addEventListener("localechange",selectedFile);d.addEventListener("close",()=>document.removeEventListener("localechange",selectedFile),{once:true});
  cancel.type="button";submit.type="submit";submit.disabled=true;foot.append(cancel,submit);picker.append(choose,filename,input);form.append(hint,picker,progress.panel,foot);d.append(form);
  let cancelRequested=false;
   cancel.onclick=()=>{if(d.dataset.pending){cancelRequested=true;cancel.disabled=true;return}d.close()};
  form.onsubmit=async e=>{
   e.preventDefault();const file=input.files?.[0];if(!file||busy||!active()||d.dataset.pending||submit.hidden)return;
   refreshId++;busy=true;paintTools();host.setAttribute("aria-busy","true");d.dataset.pending="true";input.disabled=choose.disabled=submit.disabled=true;cancel.disabled=false;cancelRequested=false;
   hint.hidden=picker.hidden=submit.hidden=true;localize(cancel,"close");progress.start();
   const valid=()=>active()&&!disposed&&d.open&&!cancelRequested;let ok=false;
   const chain=beginInteraction(record,"learning.map.archive.import");
   try{
    const result=await store.importArchive(file,{valid,progress:(done,total)=>{if(valid())progress.update(done,total)}});
    ok=true;undo=null;if(valid()){setToolbar("files",null);const n=store.graph.nodes.find(n=>n.id===result.id);if(n)revealNode(n);progress.complete("studyMapImportReady")}
   }catch(e){if(valid()){progress.fail(archiveError(e));hint.hidden=picker.hidden=submit.hidden=false;localize(cancel,"repoCancel")}}
   finally{delete d.dataset.pending;input.disabled=choose.disabled=cancel.disabled=false;submit.disabled=ok||!input.files?.length;busy=false;host.removeAttribute("aria-busy");if(cancelRequested&&d.open)d.close();if(!disposed)queue();finishInteraction(record,chain,ok?"complete":"error")}
  };
  d.showModal();
 }
 async function exportMapZip(){
  if(!toolEnabled("studyMapExport"))return;
  if(typeof store.exportArchive!=="function"){notice("studyMapUpdateRequired");return}
  const {d}=modal("studyMapExport"),progress=archiveProgress(d),foot=element("div","studyArchiveFooter"),downloadLink=localize(element("a","studyArchiveDownload"),"studyMapDownloadZip"),done=localize(element("button"),"close");
  d.classList.add("studyArchiveDialog");downloadLink.hidden=true;done.disabled=false;let exportCancelled=false;done.onclick=()=>{if(d.dataset.pending){exportCancelled=true;done.disabled=true;return}d.close()};foot.append(done,downloadLink);d.append(progress.panel,foot);progress.start();d.dataset.pending="true";d.showModal();
  refreshId++;busy=true;paintTools();const valid=()=>active()&&!disposed&&d.open&&!exportCancelled;const chain=beginInteraction(record,"learning.map.archive.export");let ok=false;
  try{
   const zip=await store.exportArchive({valid,progress:(n,total)=>{if(valid())progress.update(n,total)}});
   if(!valid())return;
   const title=(store.rows.get(store.graph.nodes[0].id)?.name||"map").replace(/[\\/:*?"<>|\x00-\x1f]/g,"_").slice(0,80),url=URL.createObjectURL(zip);downloadLink.href=url;downloadLink.download=downloadFilename(title+"-map.zip");downloadLink.hidden=false;d.addEventListener("close",()=>setTimeout(()=>URL.revokeObjectURL(url),C.downloadRevokeMs),{once:true});downloadLink.click();
   ok=true;progress.complete("studyMapExportReady");
  }catch(e){if(valid())progress.fail(archiveError(e))}
  finally{busy=false;delete d.dataset.pending;done.disabled=false;if(exportCancelled&&d.open)d.close();if(!disposed)queue();finishInteraction(record,chain,ok?"complete":"error")}
 }
 function fileRow(ref){const row=element("div","studyAttachmentPreview"),info=element("span","wsFileInfo"),name=element("span","wsFileName"),size=element("small","studyAttachmentSize");name.textContent=ref.name;name.title=ref.name;size.textContent=sizeLabel(ref.size);info.append(name,size);row.append(fileIcon(ref.name),info);return row}
 async function readFile(n,ref,parentChainId){const started=performance.now(),chain=beginInteraction(record,C.attachmentEvents.read);let ok=false;try{const file=await store.readAttachment(n.id,ref.id);ok=true;return file}finally{const durationMs=performance.now()-started;trace(C.attachmentEvents.read,{chainId:chain.chainId,parentChainId,nodeId:n.id,bytes:ref.size,ok,durationMs});finishInteraction(record,chain,ok?"complete":"error")}}
 async function attachmentAction(n,download,ref=null,editorOptions={}){
  if(busy||!active())return;const refs=attachmentFiles(n);if(!ref&&refs.length!==1){attachmentDirectory(n,false,download);return}ref=ref||refs[0];
  const event=events[download?"download":"view"],chain=beginInteraction(record,event);busy=true;const started=performance.now();let ok=false;
  try{
   if(download){const file=await readFile(n,ref);if(!active())return;const url=URL.createObjectURL(file),a=element("a");a.href=url;a.download=downloadFilename(ref.name);try{a.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),C.downloadRevokeMs)}}
   else{const gallery=refs.filter(f=>CORE.workspace.imageTypes.includes(f.mime)).map(f=>({...f,getFile:()=>readFile(n,f,chain.chainId),chainId:chain.chainId}));if(await viewAttachment(ref,()=>readFile(n,ref,chain.chainId),gallery,editorOptions)===false){notice("studyUnsupported");return}}
   ok=true;
  }catch{if(active())notice("failed")}finally{busy=false;trace(event,{chainId:chain.chainId,nodeId:n.id,bytes:ref.size,ok,durationMs:performance.now()-started});observeFrame(record,chain,()=>active()&&!disposed);finishInteraction(record,chain,ok?"complete":"error")}
 }
 function attachmentDirectory(n,pickNow=false,download=false){
  if(busy||!active()||[...attachmentDialogs].some(d=>d.open))return;
  const chain=beginInteraction(record,C.attachmentEvents.directory);
  const {d,h}=modal(n.name,true),summary=element("p","studyAttachmentSummary"),hint=localize(element("p","studyAttachmentHint"),"studyRemoveFilesHint"),list=element("div","studyAttachmentList"),foot=element("div","studyAttachmentActions studyAttachmentDirectoryActions"),add=localize(element("button"),"studyDirectoryAdd"),downloadButton=localize(element("button"),"ws_download"),remove=localize(element("button"),"studyDirectoryRemove"),done=localize(element("button"),"close"),fileBar=element("div","studyAttachmentActions studyAttachmentDirectoryActions studyFileToolbar"),fileStatus=element("p","studyAttachmentHint studyFileSelectionStatus"),all=localize(element("button","studyAttachmentAll"),"studySelectAll"),picker=element("input"),error=element("p"),status=element("p","studyAttachmentHint");
  d.classList.add("studyAttachmentDirectory");picker.type="file";picker.multiple=true;picker.hidden=true;error.setAttribute("role","alert");error.hidden=true;hint.hidden=true;status.hidden=true;status.setAttribute("role","status");all.hidden=true;h.parentElement.append(all);foot.append(add,downloadButton,remove,done);fileBar.hidden=true;fileStatus.hidden=true;fileStatus.setAttribute("role","status");d.append(summary,hint,list,error,status,fileStatus,picker,foot,fileBar);
  let limit=C.attachmentPageSize,painted=0,mode=download?"download":"view",selected=new Set(),readyAt=Infinity,guardTimer=0,pickerRequested=false,fileMode=false,fileId=null,fileReadyAt=0,fileTimer=0;
  const guarded=()=>performance.now()<readyAt;
  const blocked=()=>guarded()||busy||!d.open||!active();
  const selecting=()=>mode!=="view";
  function guardEvent(e){if(!guarded())return;e.preventDefault();e.stopImmediatePropagation();trace(C.attachmentEvents.guard,{chainId:chain.chainId,durationMs:performance.now()-chain.start,ok:true})}
  d.addEventListener("click",guardEvent,true);
  d.addEventListener("cancel",e=>{guardEvent(e);if(!e.defaultPrevented&&(selecting()||fileMode)){e.preventDefault();if(!blocked()){if(fileMode)leaveFileMode();else setMode("view")}}});
  function controls(){
   const disabled=guarded()||busy,refs=attachmentFiles(n),count=selected.size,total=refs.length,full=count===total&&total>0,choosing=selecting();
   add.disabled=disabled||choosing;done.disabled=disabled;foot.hidden=fileMode;fileBar.hidden=!fileMode;fileStatus.hidden=!fileMode;
   downloadButton.disabled=disabled||mode==="remove"||mode==="download"&&!count;
   remove.disabled=disabled||mode==="download"||mode==="remove"&&(!count||full)||mode==="view"&&(total<2||!allowDelete());
   localize(downloadButton,mode==="download"?"studyDownloadConfirm":"ws_download");
   localize(remove,mode==="remove"?"studyRemoveFilesConfirm":"studyDirectoryRemove");
   if(mode==="download")downloadButton.textContent+=" ("+sizeFormatterText(count)+")";
   if(mode==="remove")remove.textContent+=" ("+sizeFormatterText(count)+")";
   localize(done,choosing?"repoCancel":"close");localize(all,full?"studyClearAll":"studySelectAll");all.hidden=!choosing;all.disabled=disabled||!total;
   downloadButton.classList.toggle("studyAttachmentActive",mode==="download");remove.classList.toggle("studyAttachmentActive",mode==="remove");
   hint.hidden=!choosing;if(choosing){localize(hint,mode==="download"?"studyDownloadHint":full?"studyKeepFile":"studyRemoveFilesHint");hint.textContent+=" "+sizeFormatterText(count)+" / "+sizeFormatterText(total)+" · "+sizeLabel(refs.filter(f=>selected.has(f.id)).reduce((sum,f)=>sum+f.size,0))}
   for(const b of list.querySelectorAll("button")){b.disabled=disabled;if(b.dataset.fileId)b.toggleAttribute("data-file-selected",fileMode&&b.dataset.fileId===fileId);if(b.dataset.fileId&&choosing){const checked=selected.has(b.dataset.fileId);b.setAttribute("aria-checked",String(checked));const mark=b.querySelector(".studyAttachmentSelect");if(mark)mark.textContent=checked?(mode==="remove"?"×":"✓"):""}}
   if(fileMode)paintFileTools();
  }
  function setMode(next){fileMode=false;fileId=null;mode=next;selected.clear();error.hidden=true;status.hidden=true;paint()}
  function leaveFileMode(){const row=[...list.querySelectorAll("[data-file-id]")].find(b=>b.dataset.fileId===fileId);clearTimeout(fileTimer);fileMode=false;fileId=null;fileReadyAt=0;controls();if(row&&!row.disabled)row.focus({preventScroll:true})}
  function paintFileTools(){
   const ref=attachmentFiles(n).find(f=>f.id===fileId);
   if(!ref){leaveFileMode();return}
   const keys=fileTools(editableTextName(ref.name));
   const signature=keys.join("|")+"|"+document.documentElement.lang+"|"+(fileId||"");
   fileStatus.textContent=ref.name+" · "+sizeLabel(ref.size);fileStatus.title=fileStatus.textContent;
   if(fileBar.signature!==signature){
    fileBar.signature=signature;fileBar.scrollLeft=0;fileBar.replaceChildren();fileBar.style.setProperty("--study-file-columns",String(keys.length));
    for(const key of keys){
     const b=element("button");b.type="button";b.dataset.fileTool=key;b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+toolIcons[key]+'</svg>';
     b.append(localize(element("span"),key));b.title=t(key);
     b.onclick=()=>{
      if(blocked()||!fileMode||performance.now()<fileReadyAt)return;
      if(key==="studyToolbarBack"){leaveFileMode();return}
      const current=attachmentFiles(n).find(f=>f.id===fileId);if(!current||!fileTools(editableTextName(current.name)).includes(key))return;
      if(key==="ws_view")openFile(current);
      else if(key==="ws_edit")openFile(current,true);
      else if(key==="studyRename")renameFile(current);
      else if(key==="studyFileDetails")fileDetails(current);
      else if(key==="ws_download")void attachmentAction(n,true,current).finally(()=>{if(d.open)controls()});
     };
     fileBar.append(b);
    }
   }
   for(const b of fileBar.children)b.disabled=blocked()||performance.now()<fileReadyAt;
  }
  all.onclick=()=>{if(blocked()||!selecting())return;const refs=attachmentFiles(n);if(selected.size===refs.length)selected.clear();else selected=new Set(refs.map(f=>f.id));error.hidden=true;controls();trace(C.attachmentEvents.batchSelect,{chainId:chain.chainId,mode,count:selected.size,total:refs.length,ok:true})};
  function fileOptions(ref,initialEdit=false){
   if(!editableTextName(ref.name))return {};
   let expected=ref;
   return {initialEdit,getFile:async()=>{if(!d.open||!active()||disposed)throw Error("file_changed");const latest=attachmentFiles(n).find(f=>f.id===ref.id);if(!latest)throw Error("file_changed");expected=latest;return readFile(n,latest,chain.chainId)},saveFile:async(output,source,saveChainId)=>{
    if(!d.open||!active()||disposed||busy)throw Error("file_changed");const task=beginInteraction(record,C.attachmentEvents.edit);busy=true;d.dataset.pending="true";controls();let ok=false;
    try{let result;try{result=await store.replaceAttachmentFile(n.id,ref.id,output,source,expected)}catch(e){if(e.message==="studyConflict")throw Error("file_changed");throw e}
     n=result.node;expected=attachmentFiles(n).find(f=>f.id===ref.id);ok=true;if(d.open){paint();queue()}if(result.cleanupFailed)trace(C.attachmentEvents.cleanup,{chainId:task.chainId,count:result.cleanupFailed,ok:false});
    }finally{busy=false;delete d.dataset.pending;if(d.open)controls();const durationMs=performance.now()-task.start;trace(C.attachmentEvents.edit,{chainId:task.chainId,parentChainId:chain.chainId,saveChainId,bytes:output.size,KBps:ok?readRateKBps(output.size,durationMs):undefined,ok,durationMs});observeFrame(record,task,()=>d.open);finishInteraction(record,task,ok?"complete":"error")}
   }};
  }
  function openFile(ref,edit=false){if(blocked())return;void attachmentAction(n,false,ref,fileOptions(ref,edit))}
  function fileDetails(ref){
   const detail=beginInteraction(record,C.attachmentEvents.details),{d:info}=modal("studyFileDetails"),fields=element("dl","studyAttachmentDetails"),close=localize(element("button"),"close");
   const addField=(key,value)=>{const label=localize(element("dt"),key),text=element("dd");text.textContent=value;fields.append(label,text);return text};
   addField("studyFileName",ref.name);addField("studyFileSize",sizeLabel(ref.size));addField("studyFileType",ref.mime);addField("studyFileIdentifier",ref.id);
   const modified=addField("studyFileModified","—");close.onclick=()=>info.close();info.append(fields,close);info.showModal();
   void readFile(n,ref,detail.chainId).then(file=>{if(info.open)modified.textContent=new Intl.DateTimeFormat(document.documentElement.lang,{dateStyle:"medium",timeStyle:"medium"}).format(file.lastModified);finishInteraction(record,detail,"complete")},()=>{if(info.open)localize(modified,"failed");finishInteraction(record,detail,"error")});
  }
  function renameFile(ref){
   const {d:formDialog}=modal("studyRename"),form=element("form"),field=element("input","studyAttachmentNameInput"),label=localize(element("label"),"studyFileName"),hint=localize(element("p","studyAttachmentHint"),"studyFileExtensionHint"),message=element("p"),actions=element("div","studyAttachmentActions repoActions"),cancel=localize(element("button"),"repoCancel"),submit=localize(element("button"),"ws_save");
   field.id="studyFileName-"+crypto.randomUUID();label.htmlFor=field.id;field.type="text";field.value=ref.name;field.maxLength=C.attachmentFilenameMax;field.required=true;message.hidden=true;message.setAttribute("role","alert");cancel.type="button";submit.type="submit";cancel.onclick=()=>{if(!formDialog.dataset.pending)formDialog.close()};actions.append(cancel,submit);form.append(label,field,hint,message,actions);formDialog.append(form);
   form.onsubmit=async e=>{e.preventDefault();if(blocked()||formDialog.dataset.pending||!field.value.trim())return;
    const task=beginInteraction(record,C.attachmentEvents.rename);busy=true;d.dataset.pending=formDialog.dataset.pending="true";controls();field.disabled=submit.disabled=cancel.disabled=true;let ok=false;
    try{n=await store.renameAttachmentFile(n.id,ref.id,field.value);ok=true;if(d.open){paint();queue()}if(formDialog.open)formDialog.close()}
    catch(e){if(formDialog.open){localize(message,e.message==="studyFileExtensionHint"||e.message==="studyConflict"?e.message:"failed");message.hidden=false}}
    finally{busy=false;delete d.dataset.pending;delete formDialog.dataset.pending;field.disabled=submit.disabled=cancel.disabled=false;if(d.open)controls();trace(C.attachmentEvents.rename,{chainId:task.chainId,parentChainId:chain.chainId,nodeId:n.id,ok,durationMs:performance.now()-task.start});observeFrame(record,task,()=>d.open);finishInteraction(record,task,ok?"complete":"error")}
   };formDialog.showModal();field.focus();
  }
  function fileMenu(ref){
   if(blocked()||selecting()||[...attachmentDialogs].some(dialog=>dialog!==d&&dialog.open))return;
   const task=beginInteraction(record,C.attachmentEvents.menu);
   fileMode=true;fileId=ref.id;fileReadyAt=performance.now()+C.attachmentActivationMs;
   clearTimeout(fileTimer);controls();
   function unlock(){if(!d.open||!fileMode)return;const remaining=fileReadyAt-performance.now();if(remaining>0){fileTimer=setTimeout(unlock,Math.ceil(remaining));return}controls()}
   fileTimer=setTimeout(unlock,C.attachmentActivationMs);
   trace(C.attachmentEvents.menu,{chainId:task.chainId,parentChainId:chain.chainId,placement:"toolbar",ok:true,durationMs:performance.now()-task.start});
   observeFrame(record,task,()=>d.open&&fileMode);finishInteraction(record,task,"complete");
  }
  const holds=new Map();
  function cancelHold(b){const hold=holds.get(b);if(hold){clearTimeout(hold.timer);holds.delete(b)}}
  function bindFileHold(b,ref){
   let suppress=false;
   b.addEventListener("pointerdown",e=>{cancelHold(b);suppress=false;if(blocked()||selecting()||e.button!==0)return;
    const hold={id:e.pointerId,x:e.clientX,y:e.clientY};hold.timer=setTimeout(()=>{if(holds.get(b)!==hold||blocked()||selecting()||!b.isConnected)return;holds.delete(b);suppress=true;fileMenu(ref,b)},CORE.workspace.holdMs);holds.set(b,hold)});
   b.addEventListener("pointermove",e=>{const hold=holds.get(b);if(hold&&hold.id===e.pointerId&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>C.tap)cancelHold(b)});
   for(const event of ["pointerup","pointercancel","pointerleave"])b.addEventListener(event,()=>cancelHold(b));
   b.addEventListener("contextmenu",e=>{e.preventDefault();cancelHold(b);if(!blocked()&&!selecting()){suppress=true;fileMenu(ref,b)}});
   b.addEventListener("keydown",e=>{suppress=false;if(e.key==="ContextMenu"||e.shiftKey&&e.key==="F10"){e.preventDefault();if(!blocked()&&!selecting())fileMenu(ref,b)}});
   return ()=>{if(!suppress)return false;suppress=false;return true};
  }
  function appendPage(){
   const refs=attachmentFiles(n);list.querySelector(".studyAttachmentMore")?.remove();
   for(const ref of refs.slice(painted,limit)){
    const b=element("button","studyAttachmentFile");b.type="button";b.dataset.fileId=ref.id;b.setAttribute("aria-label",ref.name);const row=fileRow(ref);
    if(selecting()){const mark=element("span","studyAttachmentSelect");mark.setAttribute("aria-hidden","true");mark.textContent=selected.has(ref.id)?(mode==="remove"?"×":"✓"):"";row.append(mark);b.setAttribute("role","checkbox");b.setAttribute("aria-checked",String(selected.has(ref.id)))}
    b.append(row);b.disabled=guarded()||busy;const suppressClick=bindFileHold(b,ref);
    b.onclick=()=>{if(suppressClick()||blocked())return;if(!selecting()){openFile(ref);return}
     if(selected.has(ref.id))selected.delete(ref.id);else selected.add(ref.id);
     error.hidden=true;controls();
    };list.append(b);
   }
   painted=Math.min(limit,refs.length);
   if(painted<refs.length){const more=localize(element("button","studyAttachmentMore"),"studyLoadMore");more.disabled=guarded()||busy;more.onclick=()=>{if(blocked())return;limit+=C.attachmentPageSize;appendPage()};list.append(more)}
  }
  function paint(){const top=list.scrollTop;h.textContent=n.name;summary.textContent=sizeFormatterText(attachmentFiles(n).length)+" "+t("studyFiles")+" · "+sizeLabel(n.size);for(const b of holds.keys())cancelHold(b);painted=0;list.replaceChildren();appendPage();list.scrollTop=top;controls()}
  async function mutate(event,fn){const task=beginInteraction(record,event);busy=true;d.dataset.pending="true";controls();let ok=false,result={};error.hidden=true;
   try{result=await fn();ok=true;if(!disposed&&d.open){paint();queue()}}
   catch(e){if(d.open){localize(error,["archive_limit","artifact_size_limit"].includes(e.code||e.message)?"studyDownloadLimit":["studyKeepFile","studyAttachmentLimit","studyConflict"].includes(e.message)?e.message:"failed");error.hidden=false}}
   finally{busy=false;delete d.dataset.pending;if(d.open)controls();const durationMs=performance.now()-task.start;trace(event,{chainId:task.chainId,parentChainId:chain.chainId,count:result.count,bytes:result.bytes,cleanupFailed:result.cleanupFailed,KBps:ok&&[C.attachmentEvents.append,C.attachmentEvents.batchDownload].includes(event)?readRateKBps(result.bytes,durationMs):undefined,ok,durationMs});observeFrame(record,task,()=>d.open);finishInteraction(record,task,ok?"complete":"error")}
  }
  function chooseFiles(){pickerRequested=true;picker.click()}
  add.onclick=()=>{if(!blocked()&&!selecting()&&!fileMode)chooseFiles()};
  function deliver(blob,name){const url=URL.createObjectURL(blob),a=element("a");a.href=url;a.download=downloadFilename(name);try{a.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),C.downloadRevokeMs)}}
  downloadButton.onclick=()=>{
   if(blocked()||fileMode)return;if(mode==="view"){setMode("download");return}if(mode!=="download"||!selected.size)return;
   const refs=attachmentFiles(n).filter(f=>selected.has(f.id)),bytes=refs.reduce((sum,f)=>sum+f.size,0);
   void mutate(C.attachmentEvents.batchDownload,async()=>{
    const valid=()=>d.open&&active()&&!disposed;
    const progress=count=>{if(valid()){localize(status,"studyDownloadPreparing");status.textContent+=" "+sizeFormatterText(count)+"/"+sizeFormatterText(refs.length);status.hidden=false}};
    progress(0);
    try{
     if(refs.length===1){const file=await readFile(n,refs[0],chain.chainId);if(!valid())throw Error("archive_cancelled");deliver(file,refs[0].name)}
     else{
      const {classicZipLimits,makeZip,safeFilename,zipBlobEntry}=await import("./agent-artifacts.js?v=0157");
      if(bytes>classicZipLimits.maxBytes||refs.length>classicZipLimits.maxEntries)throw Error("artifact_size_limit");
      const entries=[],used=new Set();
      for(const ref of refs){if(!valid())throw Error("archive_cancelled");let name;try{name=safeFilename(ref.name)}catch{name="attachment-"+ref.id.slice(4)}
       if(used.has(name.normalize("NFC").toLowerCase())){try{name=safeFilename(ref.id.slice(4)+"-"+name)}catch{name="attachment-"+ref.id.slice(4)}}
       while(used.has(name.normalize("NFC").toLowerCase()))name="attachment-"+crypto.randomUUID();
       used.add(name.normalize("NFC").toLowerCase());const file=await readFile(n,ref,chain.chainId);entries.push(await zipBlobEntry(name,file,valid));progress(entries.length);
      }
      if(!valid())throw Error("archive_cancelled");
      const title=n.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,"_").trim().slice(0,C.attachmentTitleMax)||"attachments";
      deliver(makeZip(entries,classicZipLimits),title+".zip");
     }
     mode="view";selected.clear();localize(status,"studyDownloadReady");status.hidden=false;return {count:refs.length,bytes};
    }catch(e){status.hidden=true;throw e}
   });
  };
  remove.onclick=()=>{
   if(blocked()||fileMode)return;
   if(mode==="view"){if(attachmentFiles(n).length<2||!allowDelete())return;setMode("remove");return}
   if(mode!=="remove"||!selected.size||selected.size>=attachmentFiles(n).length||!allowDelete())return;
   const ids=[...selected];void mutate(C.attachmentEvents.remove,async()=>{const progress=createFrozenProgress(t,{title:"manageDelete"});try{const result=await store.removeAttachments(n.id,ids,p=>progress.update(p));n=result.node;mode="view";selected.clear();if(result.cleanupFailed){localize(error,"studyCleanupPending");error.hidden=false;trace(C.attachmentEvents.cleanup,{chainId:chain.chainId,count:result.cleanupFailed,ok:false})}return {count:result.removedCount,bytes:result.bytes,cleanupFailed:result.cleanupFailed}}finally{progress.close()}})
  };
  done.onclick=()=>{if(!blocked()){if(selecting())setMode("view");else d.close()}};
  picker.addEventListener("cancel",()=>{pickerRequested=false});
  picker.onchange=()=>{const files=[...picker.files],intent=pickerRequested;pickerRequested=false;picker.value="";if(!files.length||busy||!d.open||!active()||(!intent&&guarded())||selecting()||fileMode)return;void mutate(C.attachmentEvents.append,async()=>{n=await store.appendAttachments(n.id,files);return {count:files.length,bytes:files.reduce((sum,f)=>sum+f.size,0)}})};
  list.addEventListener("scroll",()=>{if(!blocked()&&painted<attachmentFiles(n).length&&list.scrollTop+list.clientHeight>=list.scrollHeight-1){limit+=C.attachmentPageSize;appendPage()}},{passive:true});
  document.addEventListener("localechange",paint);d.addEventListener("close",()=>{clearTimeout(guardTimer);clearTimeout(fileTimer);for(const b of holds.keys())cancelHold(b);document.removeEventListener("localechange",paint)},{once:true});
  paint();d.showModal();readyAt=performance.now()+C.attachmentActivationMs;d.dataset.activationGuard="true";function unlock(){if(!d.open)return;const remaining=readyAt-performance.now();if(remaining>0){guardTimer=setTimeout(unlock,Math.ceil(remaining));return}delete d.dataset.activationGuard;controls()}
  guardTimer=setTimeout(unlock,C.attachmentActivationMs);if(pickNow)chooseFiles();
  trace(C.attachmentEvents.directory,{chainId:chain.chainId,count:attachmentFiles(n).length,ok:true,durationMs:performance.now()-chain.start});observeFrame(record,chain,()=>d.open);finishInteraction(record,chain);
 }
 function attachmentForm(n,rename){
  if(busy||!active())return;
  const {d}=modal(rename?"studyRename":"studyAttachment"),form=element("form"),name=element("input"),label=localize(element("label"),"studyAttachmentName"),hint=localize(element("p"),"studyAttachmentHint"),input=element("input"),picker=element("div","studyFilePicker"),choose=element("button","studyFileChoose"),chooseText=localize(element("span"),"studyChooseFile"),empty=localize(element("p","studyFileEmpty"),"studyNoFile"),list=element("div","studyAttachmentList"),summary=element("p","studyAttachmentSummary"),actions=element("div","repoActions studyAttachmentActions"),cancel=localize(element("button"),"repoCancel"),submit=localize(element("button"),rename?"ws_save":"repoCreate"),error=element("p");let selected=[];
  name.id="studyAttachmentName-"+crypto.randomUUID();label.htmlFor=name.id;name.type="text";name.className="studyAttachmentNameInput";name.required=true;name.maxLength=rename&&!n.files?255:C.attachmentTitleMax;name.value=rename?n.name:"";input.type="file";input.multiple=true;input.hidden=true;choose.type="button";choose.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M5 3h9l5 5v13H5zM14 3v5h5M12 11v6m-3-3h6"/></svg>';choose.append(chooseText);choose.onclick=()=>input.click();picker.append(choose,empty,summary,list,input);cancel.type="button";submit.type="submit";cancel.onclick=()=>{if(!d.dataset.pending)d.close()};actions.append(cancel,submit);error.hidden=true;error.setAttribute("role","alert");form.append(label,name,hint);if(!rename)form.append(picker);form.append(error,actions);d.append(form);
  function paint(){submit.disabled=busy||!name.value.trim()||(!rename&&(!selected.length||selected.length>C.attachmentFileMax));if(rename)return;empty.hidden=!!selected.length;summary.hidden=!selected.length;summary.textContent=sizeFormatterText(selected.length)+" "+t("studyFiles")+" · "+sizeLabel(selected.reduce((s,f)=>s+f.size,0));localize(chooseText,selected.length?"studyAddFiles":"studyChooseFile");list.replaceChildren(...selected.map((f,i)=>{const row=fileRow(f),b=element("button","studyAttachmentRemove");b.type="button";b.textContent="×";b.setAttribute("aria-label",t("studyRemoveFile")+" "+f.name);b.onclick=()=>{selected.splice(i,1);paint()};row.append(b);return row}))}
  input.onchange=()=>{selected.push(...input.files);input.value="";if(selected.length>C.attachmentFileMax){localize(error,"studyAttachmentLimit");error.hidden=false}else error.hidden=true;paint()};name.oninput=paint;document.addEventListener("localechange",paint);d.addEventListener("close",()=>document.removeEventListener("localechange",paint),{once:true});
  form.onsubmit=async e=>{e.preventDefault();if(submit.disabled||busy||!active())return;d.dataset.pending="true";submit.disabled=cancel.disabled=choose.disabled=true;error.hidden=true;try{if(rename)await renameNode(n.id,{name:name.value});else{d.close();await createNode("attachment",{name:name.value},n.id,selected)}if(d.open)d.close()}catch{if(d.open){localize(error,"failed");error.hidden=false}else if(active()&&!disposed)notice("failed")}finally{delete d.dataset.pending;cancel.disabled=choose.disabled=false;if(d.open)paint()}};paint();d.showModal();
 }
 const config=CORE.workspace.composerActions;
 const actions={
  studyFit:()=>center(true),
  studyArrange:async()=>{
   if(undo){
    await change("undo",g=>{g.nodes=undo});
   }else{
    undo=structuredClone(store.graph.nodes);
    await change("layout",g=>arrange(g.nodes));
   }
   if(!disposed)center(true);
  },
  studyGrid:()=>{v.grid=!v.grid;queue();save()},
  studyCurve:()=>{v.curve=!v.curve;queue();save()}
 };
 for(const [key,n] of Object.entries({padding:config.panelPaddingPx,gap:config.panelGapPx,touch:config.panelTouchPx,label:config.panelLabelPx})){
  bar.style.setProperty("--ws-panel-"+key,n+"px");
 }
 bar.style.setProperty("--ws-action-icon",config.iconPx+"px");
 bar.style.setProperty("--ws-action-radius",config.menuRadiusPx+"px");
 const routes={studyCanvasSettings:"canvas",studyNodeActions:"pick",studyMapFiles:"files",studyMultiSelect:"multi",studyMultiActions:"multiActions",studyCreateGroup:"create",studyManageGroup:"manage",studyStructureGroup:"structure",studyFileGroup:"nodeFiles"};
 const hints=new Set(["studyPickNode","studyDragNode","studyTarget"]);
 const canvasTools=new Set(Object.keys(actions));
 const menuAccessible=()=>!disposed&&!host.hidden&&active();
 function toolEnabled(key){
  if(!menuAccessible()||gesture)return false;
  if(key==="studyToolbarBack")return true;
  if(key==="studyBatchDelete")return multiSelected.size>0&&allowDelete();
  if(key==="studyBatchMove"&&!multiSelected.size)return false;
  if(["studyMultiActions","studySelectDescendants","studyClearSelection"].includes(key)&&!multiSelected.size)return false;
  if(canvasTools.has(key))return (!busy||miniActive&&key!=="studyArrange")&&(!verifying||key!=="studyArrange");
  if(key==="studyCanvasSettings")return !busy||miniActive;
  return !busy&&!verifying&&performance.now()>=readyAt;
 }
 function dispatchTool(key){
  if(!toolEnabled(key))return;
  if(key==="studyToolbarBack"){backToolbar();return}
  if(key==="studySingleSelect"){setToolbar("single",null);return}
   if(key==="studyMultiSelect"){multiSelected.clear();setToolbar("multi",null);return}
   if(key==="studySelectAll"){for(const n of store.graph.nodes)multiSelected.add(n.id);queue();return}
   if(key==="studySelectDescendants"){const result=selectDescendants(store.graph.nodes,multiSelected);multiSelected.clear();for(const id of result)multiSelected.add(id);queue();return}
   if(key==="studyClearSelection"){multiSelected.clear();setToolbar("multi",null);return}
   if(key==="studyBatchMove"){if(!multiSelected.size)return;setToolbar("multiMove",null);armed={batchMove:true};queue();return}
   if(key==="studyBatchDelete"){void batchDeleteSelected();return}
   if(routes[key]){setToolbar(routes[key],routes[key]==="pick"||routes[key]==="canvas"||routes[key]==="files"?null:menuNode);return}
  if(actions[key]){void actions[key]();return}
  if(key==="studyMapImport"){importMapZip();return}
  if(key==="studyMapExport"){void exportMapZip();return}
  nodeAction(key);
 }
 function paintTools(){
  const type=nodeType(menuNode?store.graph.nodes.find(n=>n.id===menuNode):null),keys=mapTools(toolbarPage,type);
  const signature=keys.join("|")+"|"+document.documentElement.lang;
  if(toolSignature!==signature){
   bar.dataset.level=toolbarPage;
   bar.setAttribute("aria-label",t(toolbarPage==="main"?"study":toolbarPage==="canvas"?"studyCanvasSettings":toolbarPage==="files"?"studyMapFiles":"studyNodeActions"));
   toolSignature=signature;bar.scrollLeft=0;bar.replaceChildren();
   bar.style.setProperty("--ws-panel-columns",String(keys.reduce((count,key)=>count+(hints.has(key)?2:1),0)));
   for(const key of keys){
    const hint=hints.has(key),b=element(hint?"div":"button",hint?"studyToolHint":"wsComposerActionRow");b.dataset.tool=key;
    if(hint)b.setAttribute("role","status");else{b.type="button";b.onclick=()=>dispatchTool(key)}
    bar.append(b);
   }
  }
  for(const b of bar.children){
   const key=b.dataset.tool,icon=key==="studyArrange"&&undo?"studyUndo":key,label=t(icon);
   if(b.title!==label||!b.firstElementChild){
    b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">'+toolIcons[icon]+'</svg><span></span>';
    b.title=b.lastElementChild.textContent=label;
    b.setAttribute("aria-label",label);
   }
   if(!hints.has(key)){const disabled=!toolEnabled(key);if(b.disabled!==disabled)b.disabled=disabled}
   if(key==="studyGrid"||key==="studyCurve"){const pressed=String(key==="studyGrid"?v.grid:v.curve);if(b.getAttribute("aria-pressed")!==pressed)b.setAttribute("aria-pressed",pressed)}
  }
 }
 board.oncontextmenu=e=>{
  const id=e.target.closest?.("[data-node]")?.dataset.node;
  if(!id)return;
  e.preventDefault();
  if(!gesture&&e.pointerType!=="touch")select(id,true,e.target.closest("[data-node]").getBoundingClientRect());
 };
 function finish(cancel=false){
  const g=gesture;if(!g)return;
  gesture=null;points.clear();clearTimeout(wheelTimer);clearTimeout(g.hold);
  if(g.held){queue();return}
  if(g.node){
   armed=null;
   const pending=movePreview;
   if(!cancel&&g.drag&&pending){
    if(g.batch){const positions=pending.positions;movePreview=null;setToolbar("multi");void change("move",graph=>{for(const n of graph.nodes){const pos=positions.get(n.id);if(pos){n.x=pos.x;n.y=pos.y}}});queue();return}
    setToolbar("structure");
    // The same transient position drives nodes and edges until storage commits.
    // Never mutate the authoritative graph or restore its old position mid-save.
    void change("move",graph=>Object.assign(graph.nodes.find(n=>n.id===g.id),{x:pending.x,y:pending.y})).finally(()=>{
     if(movePreview===pending){movePreview=null;if(!disposed)queue()}
    });
   }else{movePreview=null;setToolbar(g.batch?"multi":"structure")}
   queue();
  }
  if(g.drag){
   save();const a=g.samples.sort((x,y)=>x-y),ms=a.reduce((x,y)=>x+y,0);
   trace("learning.map.gesture.end",{durationMs:performance.now()-g.start,totalNodeCount:store.graph.nodes.length,visibleNodeCount:buttons.size,frameSampleCount:a.length,fps:ms?1000*a.length/ms:undefined,frameIntervalP95Ms:a[Math.ceil(a.length*.95)-1]});
  }else if(!cancel&&g.id&&!g.node)select(g.id);
  else if(!cancel&&!g.id&&!g.wheel&&!g.node)close();
  queue();
 }
 const point=e=>[e.clientX-rect.left,e.clientY-rect.top];
 function previewMove(g,p){
  const dx=(p[0]-g.first[0])/v.s,dy=(p[1]-g.first[1])/v.s;
   movePreview=g.batch?{positions:new Map(g.origins.map(([id,pos])=>[id,{x:pos.x+dx,y:pos.y+dy}]))}:{id:g.id,x:g.origin.x+dx,y:g.origin.y+dy};
 }
 const begin=()=>({samples:[],start:performance.now()});
 board.onpointerdown=e=>{
  if(busy&&!miniActive||e.button!==0)return;
  if(gesture?.wheel)finish();
  if(!gesture)rect=board.getBoundingClientRect();
  board.setPointerCapture(e.pointerId);
  const p=point(e);points.set(e.pointerId,p);
  if(!gesture){
   const id=busy||verifying?null:e.target.closest?.("[data-node]")?.dataset.node,node=id&&(id===armed?.move||armed?.batchMove&&multiSelected.has(id))?store.graph.nodes.find(n=>n.id===id):null;
   gesture={...begin(),id,node,batch:!!(node&&armed?.batchMove),origins:armed?.batchMove?[...multiSelected].map(id=>{const n=store.graph.nodes.find(n=>n.id===id);return [id,{x:n.x,y:n.y}]}):null,origin:node&&{x:node.x,y:node.y},first:p};
   if(id&&!node){
    const g=gesture;
    g.hold=setTimeout(()=>{
     if(g!==gesture||disposed||host.hidden||!active()||g.drag||points.size!==1||!byId(id))return;
     g.held=true;select(id,true,buttons.get(id)?.getBoundingClientRect());
    },CORE.workspace.holdMs);
   }
  }else{
   clearTimeout(gesture.hold);
   if(gesture.held){gesture.held=false;setToolbar("pick",null)}
   gesture.drag=true;
   if(gesture.node){movePreview=null;gesture.node=null;setToolbar("structure")}
  }
 };
 board.onpointermove=e=>{
  if(!points.has(e.pointerId))return;
  const before=[...points.values()],p=point(e),g=gesture;
  if(g.held)return;
  if(!g.drag&&Math.hypot(p[0]-g.first[0],p[1]-g.first[1])<C.tap)return;
  clearTimeout(g.hold);g.drag=true;points.set(e.pointerId,p);
  const after=[...points.values()];
  if(g.node)previewMove(g,p)
  else zoomAt(v,midpoint(before),midpoint(after),distance(after)/distance(before));
  queue();
 };
 board.onpointerup=e=>{
  if(!points.has(e.pointerId))return;
  const g=gesture;
  if(g&&!g.held&&points.size===1&&!g.drag&&!g.node){
   if(Math.hypot(...point(e).map((v,i)=>v-g.first[i]))>=C.tap)g.drag=true;
  }
  if(g?.node&&!g.held&&points.size===1){
   const p=point(e);
   if(g.drag||Math.hypot(p[0]-g.first[0],p[1]-g.first[1])>=C.tap){
    g.drag=true;previewMove(g,p);
   }
  }
  if(points.delete(e.pointerId)&&!points.size)finish();
 };
 board.onpointercancel=board.onlostpointercapture=e=>{if(points.has(e.pointerId))finish(true)};
 board.onwheel=e=>{
  e.preventDefault();if(points.size||busy&&!miniActive)return;
  gesture??={...begin(),wheel:true,drag:true};
  zoomAt(v,point(e),point(e),Math.exp(-e.deltaY*C.wheelFactor));queue();
  clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>finish(),C.wheelDelay);
 };
 let resizeFrame,appearance;
 const cancelGesture=()=>finish(true);
 window.addEventListener("blur",cancelGesture);
 const observer=new ResizeObserver(()=>{
  if(host.hidden||disposed)return;
  if(surface===inDock()&&rect&&board.clientWidth===Math.round(w)&&board.clientHeight===Math.round(h)&&Math.abs(board.getBoundingClientRect().top-rect.top)<1&&Math.abs(board.getBoundingClientRect().left-rect.left)<1)return;
  if(!resizeFrame)resizeFrame=requestAnimationFrame(()=>{
   resizeFrame=0;if(!disposed&&!host.hidden){finish(true);resize()}
  });
 });
 observer.observe(board);observer.observe(header);
 const theme=new MutationObserver(resize);theme.observe(document.documentElement,{attributes:true,attributeFilter:["style","lang"]});
 resize();cancelAnimationFrame(frame);draw();
 if(store.cleanupFailed)trace(C.attachmentEvents.cleanup,{ok:false,count:store.cleanupFailed});
 trace(restored?"learning.map.restore":"learning.map.open",{totalNodeCount:store.graph.nodes.length,visibleNodeCount:buttons.size,durationMs:performance.now()-start});
 if(store.provisional)reconcileVisible();
 return {initializeViewport(){resize()},get busy(){return busy},get externalReady(){return !disposed&&!busy&&!verifying&&active()},
  async external(fn){
   if(disposed||busy||verifying||!active())throw Error("unavailable");
   busy=true;const started=performance.now(),before=store.graph,revision=before.revision;
   let ok=false;
   try{const result=await fn(store);ok=true;return result}
   finally{busy=false;undo=null;if(appearance)appearance.dirty=true;if(!disposed&&!host.hidden){close();queue()}trace("learning.map.external",{ok,revisionBefore:revision,revisionAfter:store.graph.revision,durationMs:performance.now()-started})}
  },
  suspend(){
   refreshId++;verifying=false;delete host.dataset.verifying;for(const d of attachmentDialogs)if(d.open)d.close();close();finish(true);
   appearance={lang:document.documentElement.lang,style:document.documentElement.style.cssText,ratio:devicePixelRatio,dirty:!!armed||!!frame};
   armed=null;
   observer.disconnect();theme.disconnect();
   cancelAnimationFrame(frame);frame=0;host.hidden=true;
  },
  resume(onRefreshed=()=>{}){
   host.hidden=false;
   observer.observe(board);observer.observe(header);
   theme.observe(document.documentElement,{attributes:true,attributeFilter:["style","lang"]});
   // The parked canvas retains pixels and node positions. ResizeObserver handles geometry changes.
   if(!appearance||appearance.dirty||appearance.lang!==document.documentElement.lang||
      appearance.style!==document.documentElement.style.cssText||appearance.ratio!==devicePixelRatio)resize();
   reconcileVisible(onRefreshed);
  },
  back(){if(!backToolbar()&&!busy)list()},destroy(){
  disposed=true;window.removeEventListener("blur",cancelGesture);document.removeEventListener("localechange",refreshLabels);for(const d of attachmentDialogs)if(d.open)d.close();clearTimeout(miniTimer);close();finish(true);save();observer.disconnect();theme.disconnect();cancelAnimationFrame(resizeFrame);cancelAnimationFrame(frame);host.remove();
 }};
 function reconcileVisible(onRefreshed=()=>{}){
   const ticket=++refreshId;verifying=true;host.dataset.verifying="true";paintTools();queue();
   const began=performance.now(),valid=()=>!disposed&&!host.hidden&&ticket===refreshId&&active()&&!busy;
   // Reveal the retained canvas on the first frame; the full storage check is
   // outside the navigation critical path. Writes and node activation wait for it.
   requestAnimationFrame(()=>{if(valid())onRefreshed();setTimeout(async()=>{
    let ok=false,changed=false;
    try{if(!valid())return;changed=await store.refresh(valid);if(changed&&valid()){undo=null;armed=null;close();queue()}ok=true}
    catch{if(valid()){trace("learning.map.restore",{ok:false});fail("failed")}}
    finally{if(ticket===refreshId&&!disposed){verifying=false;delete host.dataset.verifying;queue();trace("learning.map.reconcile",{ok,changed,durationMs:performance.now()-began})}}
   },0)});
 }
}
