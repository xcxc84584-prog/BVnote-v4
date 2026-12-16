import {downloadFilename} from "./download-filename.js?v=0143";
import {CORE} from "./linkcore.js?v=0143";
import {limits as C,zoomAt,arrange,isAttachment,attachmentFiles,nodePosition,contextMenuPosition} from "./study-model.js?v=0143";
import {fileIcon} from "./workspace.js?v=0143";
import {editableTextName} from "./text-piece-document.js?v=0143";
import {beginInteraction,finishInteraction,observeFrame,readRateKBps} from "./foreground-performance.js?v=0143";
const element=(tag,cls="")=>Object.assign(document.createElement(tag),{className:cls});
const events={attachment:"learning.attachment.create",view:"learning.attachment.view",download:"learning.attachment.download",add:"learning.node.create",copy:"learning.node.copy",remove:"learning.node.delete",rename:"learning.node.rename",move:"learning.node.move",link:"learning.node.link",layout:"learning.map.arrange",undo:"learning.map.undo"};
const midpoint=([a,b=a])=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const distance=([a,b=a])=>Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]));
const toolIcons={
 studyFit:'<path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5"/><rect x="7" y="8" width="10" height="8" rx="1.5"/>',
 studyArrange:'<path d="m12 2 4 4-4 4-4-4z M12 10v6 M4 16v-1.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2V16"/><circle cx="4" cy="18.5" r="2.25"/><circle cx="12" cy="18.5" r="2.25"/><circle cx="20" cy="18.5" r="2.25"/>',
 studyUndo:'<path d="M9 5 3 11l6 6M3 11h12a6 6 0 0 1 6 6v2"/>',
 studyGrid:'<circle cx="5" cy="5" r="1.2"/><circle cx="12" cy="5" r="1.2"/><circle cx="19" cy="5" r="1.2"/><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/><circle cx="5" cy="19" r="1.2"/><circle cx="12" cy="19" r="1.2"/><circle cx="19" cy="19" r="1.2"/>',
 studyCurve:'<circle cx="4" cy="19" r="2"/><circle cx="20" cy="5" r="2"/><path d="M6 19C19 19 5 5 18 5"/>'
};
export function mountMap({store,t,record,editNode,deleteNode,fail,list,chat,active,allowDelete,viewAttachment,mountTarget=()=>document.querySelector(".awChatScroll[data-mounted]")||document.body}){
 const start=performance.now(),chainId=crypto.randomUUID(),key="study.view."+store.key;
 const host=element("section"),board=element("div","studyBoard"),canvas=element("canvas"),layer=element("div","studyLayer"),info=element("div","studyInfo"),scale=element("div","studyScale"),popup=element("div","studyPopup");
 host.id="studyMap";popup.hidden=true;const bar=element("div","studyTools wsComposerActionMenu");
 bar.setAttribute("role","group");
 const mini=element("div","studyNodeProgress"),miniHead=element("div","studyNodeProgressHead"),miniTitle=element("strong"),miniValue=element("span"),miniDetail=element("div","studyNodeProgressDetail"),miniStage=element("span"),miniName=element("span"),miniBar=element("progress");mini.hidden=true;mini.setAttribute("role","status");mini.setAttribute("aria-live","polite");miniBar.max=100;miniHead.append(miniTitle,miniValue);miniDetail.append(miniStage,miniName);mini.append(miniHead,miniDetail,miniBar);
 board.append(canvas,layer,info,scale,mini);host.append(board,bar,popup);mountTarget().append(host);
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
  return {update,finish(ok){miniActive=false;if(disposed)return;if(ok)update(keys.length);mini.dataset.state=ok?"complete":"failed";localize(miniTitle,ok?(deleting?"studyNodeDeleted":"studyNodeCreated"):(deleting?"studyNodeDeleteFailed":"studyNodeCreateFailed"));miniValue.textContent=ok?"✓":"!";miniStage.textContent="";delete miniStage.dataset.t;miniBar.hidden=true;miniTimer=setTimeout(()=>{mini.hidden=true},ok?C.nodeNoticeSuccessMs:C.nodeNoticeFailureMs)}};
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
 const localize=(el,key)=>{el.dataset.t=key;el.textContent=t(key);return el};
 function draw(){
  frame=0;if(disposed||host.hidden||!w||!h)return;
  const {nodes,links}=preview?.graph||store.graph;
  const index=new Map(),visible=new Set(),s=v.s;
  layer.style.transform="translate("+v.x+"px,"+v.y+"px) scale("+s+")";
  ctx.clearRect(0,0,w,h);ctx.strokeStyle=ink;ctx.lineWidth=1.5;
  board.classList.toggle("grid",v.grid);
  paintTools();
  scale.textContent=percent();
  info.textContent=armed?t(armed.link?"studyTarget":"studyMove"):byId(nodes[0].id).name+"\n"+t("studyNodes")+" · "+nodes.length+(verifying?"\n"+t("studyStageVerifyRepo"):"");
  for(const n of nodes){
   const pos=movePreview?.id===n.id?movePreview:n;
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
    b.setAttribute("aria-haspopup","menu");
    b.onkeydown=e=>{
     if(e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10")){
      e.preventDefault();select(n.id,true,b.getBoundingClientRect());
     }
    };
    layer.append(b);buttons.set(n.id,b);
   }
   const pending=preview?.pendingId===n.id||preview?.removedId===n.id;
   b.classList.toggle("studyNodePending",pending);b.classList.toggle("studyNodeCreating",pending&&!!preview.creating);b.disabled=pending;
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
  if(gesture){
   const now=performance.now();
   if(gesture.last&&gesture.samples.length<C.samples)gesture.samples.push(now-gesture.last);
   gesture.last=now;
  }
 }
 function queue(){if(!frame)frame=requestAnimationFrame(draw)}
 function center(fit){
  if(!w||!h)return;close();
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
  const d=Math.min(devicePixelRatio,2);
  if(canvas.width!==Math.floor(w*d)||canvas.height!==Math.floor(h*d)){
   canvas.width=w*d;canvas.height=h*d;
   canvas.style.width=w+"px";canvas.style.height=h+"px";
  }
  ctx.setTransform(d,0,0,d,0,0);
  ink=getComputedStyle(board).getPropertyValue("--border").trim()||getComputedStyle(board).color;queue();if(!popup.hidden&&menuNode)requestAnimationFrame(()=>{if(!popup.hidden&&menuNode)positionMenu(buttons.get(menuNode)?.getBoundingClientRect())});
 }
 let unlockTimer,refreshId=0,menuNode=null;
 const close=()=>{clearTimeout(unlockTimer);menuNode=null;popup.hidden=true;popup.style.removeProperty("left");popup.style.removeProperty("top");popup.style.removeProperty("right");popup.style.removeProperty("max-height");popup.style.removeProperty("max-width")};
 function positionMenu(anchor){if(!anchor)return;const bounds=board.getBoundingClientRect(),outer=host.getBoundingClientRect(),inset=C.contextInsetPx;popup.style.maxHeight=Math.max(0,bounds.height-2*inset)+"px";popup.style.maxWidth=Math.max(0,bounds.width-2*inset)+"px";const {x,y}=contextMenuPosition(anchor,bounds,popup.getBoundingClientRect());popup.style.right="auto";popup.style.left=(x-outer.left)+"px";popup.style.top=(y-outer.top)+"px"}
 function show(items,title,anchor=null,id=null){
  close();menuNode=id;popup.replaceChildren();popup.hidden=false;
  const delay=title?CORE.workspace.contextActivationDelayMs:0;
  const readyAt=performance.now()+delay;
  if(title){const label=element("strong");label.textContent=title;popup.append(label)}
  for(const [label,action] of items){
   const b=localize(element("button"),label);
   b.disabled=!!delay;
   b.onclick=()=>{
    if(popup.hidden||busy||verifying||!active()||performance.now()<readyAt)return;
    close();action();
   };
   popup.append(b);
  }
  if(anchor){
   positionMenu(anchor);
   trace("learning.node.menu",{placement:"anchor",durationMs:performance.now()-(readyAt-delay)});
  }
  if(delay)unlockTimer=setTimeout(()=>{
   for(const b of popup.querySelectorAll("button"))b.disabled=false;
  },delay);
 }
 async function run(op,fn,form=false,pending=null,progressSpec=null){
  if(busy||verifying||!active()){if(form)throw Error("failed");return}
  const previousIds=progressSpec&&op!=="remove"?new Set(store.graph.nodes.map(n=>n.id)):null;
  refreshId++;busy=true;const began=performance.now();let progress=null,ok=false;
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
   busy=false;progress?.finish(ok);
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
 function select(id,actions=false,anchor=null){
  if(busy||verifying||!active())return;
  const n=store.graph.nodes.find(n=>n.id===id),row=byId(id);
  if(armed?.link){
   const a=armed.link;armed=null;queue();
   if(a!==id)void change("link",g=>{
    const i=g.links.findIndex(pair=>pair.includes(a)&&pair.includes(id));
    if(i<0)g.links.push([a,id]);else g.links.splice(i,1);
   });
   return;
  }
  armed=null;
  if(!actions){if(isAttachment(n)){attachmentDirectory(n);return}trace("learning.chat.open",{nodeId:id});chat(row,chainId);return}
  if(isAttachment(n)){
   const items=[["ws_view",()=>attachmentDirectory(n)],["ws_download",()=>void attachmentAction(n,true)],["studyChild",()=>editNode({key:"studyChild",row,scope:store.scope,submit:input=>createNode("add",input,id)})],["studyAttachment",()=>attachmentForm(n,false)],["studyAddFiles",()=>attachmentDirectory(n,true)],["studyRename",()=>attachmentForm(n,true)],["studyMove",()=>{armed={move:id};queue()}],["studyLink",()=>{armed={link:id};queue()}],["studyDelete",()=>{if(allowDelete())deleteNode(row,store.graph.nodes.filter(m=>m.parent===id).length,()=>remove(id))}]];
   show(items,row.name,anchor,id);return;
  }
  const ask=(key,parent)=>{
   const op=key==="studyRename"?"rename":key==="studyCopy"?"copy":"add";
   editNode({key,row,scope:n.parent?store.scope:null,submit:input=>
    op==="rename"?renameNode(id,input):createNode(op,input,parent)});
  };
  const items=[["studyChild",()=>ask("studyChild",id)],["studyAttachment",()=>attachmentForm(n,false)]];
  if(n.parent)items.push(["studyPeer",()=>ask("studyPeer",n.parent)]);
  items.push(["studyRename",()=>ask("studyRename")],["studyMove",()=>{armed={move:id};queue()}],
   ["studyCopy",()=>ask("studyCopy",n.parent||id)],["studyLink",()=>{armed={link:id};queue()}]);
  if(n.parent)items.push(["studyDelete",()=>{
   const count=store.graph.nodes.filter(m=>m.parent===id).length;
   if(allowDelete())deleteNode(row,count,()=>remove(id));
  }]);
  show(items,row.name,anchor,id);
 }
 const attachmentDialogs=new Set();
 async function writeAttachment(files,write){const chain=beginInteraction(record,events.attachment),bytes=files.reduce((n,f)=>n+f.size,0);let ok=false;try{const result=await write();ok=true;return result}finally{const durationMs=performance.now()-chain.start;trace(events.attachment,{chainId:chain.chainId,count:files.length,bytes,KBps:ok?readRateKBps(bytes,durationMs):undefined,ok,durationMs});observeFrame(record,chain,()=>active()&&!disposed);finishInteraction(record,chain,ok?"complete":"error")}}
 function modal(title,rawTitle=false){
  const d=element("dialog","studyAttachmentDialog"),head=element("div","dialogHead"),h=element("h2");
  if(rawTitle)h.textContent=title;else localize(h,title);h.id="studyAttachmentTitle-"+crypto.randomUUID();d.setAttribute("aria-labelledby",h.id);head.append(h);d.append(head);
  for(const [key,value] of [["dialog-width",C.attachmentDialogWidthPx+"px"],["list-height",C.attachmentListHeightVh+"dvh"],["input-height",C.attachmentInputHeightPx+"px"],["input-radius",C.attachmentInputRadiusPx+"px"],["remove-size",C.attachmentRemoveSizePx+"px"],["selection-size",C.attachmentSelectionSizePx+"px"],["selection-radius",C.attachmentSelectionRadiusPx+"px"],["action-gap",C.attachmentActionGapPx+"px"]])d.style.setProperty("--study-attachment-"+key,value);
  d.addEventListener("cancel",e=>{if(d.dataset.pending)e.preventDefault()});d.addEventListener("close",()=>{attachmentDialogs.delete(d);d.remove()},{once:true});attachmentDialogs.add(d);document.body.append(d);return {d,h};
 }
 function notice(message){const {d}=modal(message);const b=localize(element("button"),"close");b.onclick=()=>d.close();d.append(b);d.showModal()}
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
  const {d,h}=modal(n.name,true),summary=element("p","studyAttachmentSummary"),hint=localize(element("p","studyAttachmentHint"),"studyRemoveFilesHint"),list=element("div","studyAttachmentList"),foot=element("div","studyAttachmentActions studyAttachmentDirectoryActions"),add=localize(element("button"),"studyDirectoryAdd"),downloadButton=localize(element("button"),"ws_download"),remove=localize(element("button"),"studyDirectoryRemove"),done=localize(element("button"),"close"),all=localize(element("button","studyAttachmentAll"),"studySelectAll"),picker=element("input"),error=element("p"),status=element("p","studyAttachmentHint");
  d.classList.add("studyAttachmentDirectory");picker.type="file";picker.multiple=true;picker.hidden=true;error.setAttribute("role","alert");error.hidden=true;hint.hidden=true;status.hidden=true;status.setAttribute("role","status");all.hidden=true;h.parentElement.append(all);foot.append(add,downloadButton,remove,done);d.append(summary,hint,list,error,status,picker,foot);
  let limit=C.attachmentPageSize,painted=0,mode=download?"download":"view",selected=new Set(),readyAt=Infinity,guardTimer=0,pickerRequested=false;
  const guarded=()=>performance.now()<readyAt;
  const blocked=()=>guarded()||busy||!d.open||!active();
  const selecting=()=>mode!=="view";
  function guardEvent(e){if(!guarded())return;e.preventDefault();e.stopImmediatePropagation();trace(C.attachmentEvents.guard,{chainId:chain.chainId,durationMs:performance.now()-chain.start,ok:true})}
  d.addEventListener("click",guardEvent,true);
  d.addEventListener("cancel",e=>{guardEvent(e);if(!e.defaultPrevented&&selecting()){e.preventDefault();if(!blocked())setMode("view")}});
  function controls(){
   const disabled=guarded()||busy,refs=attachmentFiles(n),count=selected.size,total=refs.length,full=count===total&&total>0,choosing=selecting();
   add.disabled=disabled||choosing;done.disabled=disabled;
   downloadButton.disabled=disabled||mode==="remove"||mode==="download"&&!count;
   remove.disabled=disabled||mode==="download"||mode==="remove"&&(!count||full)||mode==="view"&&(total<2||!allowDelete());
   localize(downloadButton,mode==="download"?"studyDownloadConfirm":"ws_download");
   localize(remove,mode==="remove"?"studyRemoveFilesConfirm":"studyDirectoryRemove");
   if(mode==="download")downloadButton.textContent+=" ("+sizeFormatterText(count)+")";
   if(mode==="remove")remove.textContent+=" ("+sizeFormatterText(count)+")";
   localize(done,choosing?"repoCancel":"close");localize(all,full?"studyClearAll":"studySelectAll");all.hidden=!choosing;all.disabled=disabled||!total;
   downloadButton.classList.toggle("studyAttachmentActive",mode==="download");remove.classList.toggle("studyAttachmentActive",mode==="remove");
   hint.hidden=!choosing;if(choosing){localize(hint,mode==="download"?"studyDownloadHint":full?"studyKeepFile":"studyRemoveFilesHint");hint.textContent+=" "+sizeFormatterText(count)+" / "+sizeFormatterText(total)+" · "+sizeLabel(refs.filter(f=>selected.has(f.id)).reduce((sum,f)=>sum+f.size,0))}
   for(const b of list.querySelectorAll("button")){b.disabled=disabled;if(b.dataset.fileId&&choosing){const checked=selected.has(b.dataset.fileId);b.setAttribute("aria-checked",String(checked));const mark=b.querySelector(".studyAttachmentSelect");if(mark)mark.textContent=checked?(mode==="remove"?"×":"✓"):""}}
  }
  function setMode(next){mode=next;selected.clear();error.hidden=true;status.hidden=true;paint()}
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
  function fileMenu(ref,anchor){
   if(blocked()||selecting()||[...attachmentDialogs].some(dialog=>dialog!==d&&dialog.open))return;
   const task=beginInteraction(record,C.attachmentEvents.menu),{d:menu,h:menuTitle}=modal(ref.name,true),actions=element("div","studyAttachmentFileMenuActions");menu.classList.add("studyAttachmentFileMenu");
   for(const [key,value] of [["menu-row",C.attachmentMenuRowPx+"px"],["menu-width",C.attachmentMenuWidthPx+"px"],["menu-icon",C.attachmentMenuIconPx+"px"],["menu-lines",C.attachmentMenuTitleLines]])menu.style.setProperty("--study-attachment-"+key,value);
   const head=menuTitle.parentElement,meta=element("div","studyAttachmentMenuMeta"),size=element("small","studyAttachmentSize");size.textContent=sizeLabel(ref.size);menuTitle.title=ref.name;head.prepend(fileIcon(ref.name));meta.append(menuTitle,size);head.append(meta);
   const glyphs={ws_view:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',ws_edit:'<path d="m14 5 5 5M4 20l5-1L20 8l-5-5L4 14z"/>',studyRename:'<path d="M4 5h16M12 5v14M8 19h8"/>',studyFileDetails:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',ws_download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>'};
   const addAction=(key,fn)=>{const b=element("button"),label=localize(element("span"),key);b.type="button";if(glyphs[key])b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">'+glyphs[key]+'</svg>';else b.className="studyAttachmentMenuClose";b.append(label);b.onclick=()=>{menu.close();fn()};actions.append(b)};
   addAction("ws_view",()=>openFile(ref));if(editableTextName(ref.name))addAction("ws_edit",()=>openFile(ref,true));addAction("studyRename",()=>renameFile(ref));addAction("studyFileDetails",()=>fileDetails(ref));addAction("ws_download",()=>void attachmentAction(n,true,ref));addAction("close",()=>{});
   menu.append(actions);menu.addEventListener("close",()=>{if(d.open&&anchor.isConnected)anchor.focus({preventScroll:true})},{once:true});menu.showModal();
   const menuReadyAt=performance.now()+C.attachmentActivationMs;let menuTimer;const menuButtons=[...actions.querySelectorAll("button")];for(const b of menuButtons)b.disabled=true;function unlockMenu(){if(!menu.open)return;const remaining=menuReadyAt-performance.now();if(remaining>0){menuTimer=setTimeout(unlockMenu,Math.ceil(remaining));return}for(const b of menuButtons)b.disabled=false}menuTimer=setTimeout(unlockMenu,C.attachmentActivationMs);menu.addEventListener("close",()=>clearTimeout(menuTimer),{once:true});menu.addEventListener("click",e=>{if(performance.now()<menuReadyAt){e.preventDefault();e.stopImmediatePropagation()}},true);
   trace(C.attachmentEvents.menu,{chainId:task.chainId,parentChainId:chain.chainId,ok:true,durationMs:performance.now()-task.start});observeFrame(record,task,()=>menu.open);finishInteraction(record,task,"complete");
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
    const b=element("button","studyAttachmentFile");b.type="button";b.dataset.fileId=ref.id;const row=fileRow(ref);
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
  add.onclick=()=>{if(!blocked()&&!selecting())chooseFiles()};
  function deliver(blob,name){const url=URL.createObjectURL(blob),a=element("a");a.href=url;a.download=downloadFilename(name);try{a.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),C.downloadRevokeMs)}}
  downloadButton.onclick=()=>{
   if(blocked())return;if(mode==="view"){setMode("download");return}if(mode!=="download"||!selected.size)return;
   const refs=attachmentFiles(n).filter(f=>selected.has(f.id)),bytes=refs.reduce((sum,f)=>sum+f.size,0);
   void mutate(C.attachmentEvents.batchDownload,async()=>{
    const valid=()=>d.open&&active()&&!disposed;
    const progress=count=>{if(valid()){localize(status,"studyDownloadPreparing");status.textContent+=" "+sizeFormatterText(count)+"/"+sizeFormatterText(refs.length);status.hidden=false}};
    progress(0);
    try{
     if(refs.length===1){const file=await readFile(n,refs[0],chain.chainId);if(!valid())throw Error("archive_cancelled");deliver(file,refs[0].name)}
     else{
      const {classicZipLimits,makeZip,safeFilename,zipBlobEntry}=await import("./agent-artifacts.js?v=0143");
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
   if(blocked())return;
   if(mode==="view"){if(attachmentFiles(n).length<2||!allowDelete())return;setMode("remove");return}
   if(mode!=="remove"||!selected.size||selected.size>=attachmentFiles(n).length||!allowDelete())return;
   const ids=[...selected];void mutate(C.attachmentEvents.remove,async()=>{const result=await store.removeAttachments(n.id,ids);n=result.node;mode="view";selected.clear();if(result.cleanupFailed){localize(error,"studyCleanupPending");error.hidden=false;trace(C.attachmentEvents.cleanup,{chainId:chain.chainId,count:result.cleanupFailed,ok:false})}return {count:result.removedCount,bytes:result.bytes,cleanupFailed:result.cleanupFailed}})
  };
  done.onclick=()=>{if(!blocked()){if(selecting())setMode("view");else d.close()}};
  picker.addEventListener("cancel",()=>{pickerRequested=false});
  picker.onchange=()=>{const files=[...picker.files],intent=pickerRequested;pickerRequested=false;picker.value="";if(!files.length||busy||!d.open||!active()||(!intent&&guarded())||selecting())return;void mutate(C.attachmentEvents.append,async()=>{n=await store.appendAttachments(n.id,files);return {count:files.length,bytes:files.reduce((sum,f)=>sum+f.size,0)}})};
  list.addEventListener("scroll",()=>{if(!blocked()&&painted<attachmentFiles(n).length&&list.scrollTop+list.clientHeight>=list.scrollHeight-1){limit+=C.attachmentPageSize;appendPage()}},{passive:true});
  document.addEventListener("localechange",paint);d.addEventListener("close",()=>{clearTimeout(guardTimer);for(const b of holds.keys())cancelHold(b);document.removeEventListener("localechange",paint)},{once:true});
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
 bar.style.setProperty("--ws-panel-columns",Object.keys(actions).length);
 for(const [key,action] of Object.entries(actions)){
  const b=element("button","wsComposerActionRow");b.type="button";b.dataset.tool=key;
  b.onclick=()=>{if((!busy||miniActive&&key!=="studyArrange")&&(!verifying||key!=="studyArrange")&&!gesture&&active()){close();armed=null;void action()}};
  bar.append(b);
 }
 function paintTools(){
  bar.setAttribute("aria-label",t("study"));
  for(const b of bar.children){
   const key=b.dataset.tool,icon=key==="studyArrange"&&undo?"studyUndo":key;
   const label=t(icon);
   if(b.title!==label){
    b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">'+toolIcons[icon]+'</svg><span></span>';
    b.title=b.lastElementChild.textContent=label;
   }
   if(key==="studyGrid"||key==="studyCurve")b.setAttribute("aria-pressed",String(key==="studyGrid"?v.grid:v.curve));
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
  if(g.held)return;
  if(g.node){
   armed=null;
   const pending=movePreview;
   if(!cancel&&g.drag&&pending){
    // The same transient position drives nodes and edges until storage commits.
    // Never mutate the authoritative graph or restore its old position mid-save.
    void change("move",graph=>Object.assign(graph.nodes.find(n=>n.id===g.id),{x:pending.x,y:pending.y})).finally(()=>{
     if(movePreview===pending){movePreview=null;if(!disposed)queue()}
    });
   }else movePreview=null;
   queue();
  }
  if(g.drag){
   save();const a=g.samples.sort((x,y)=>x-y),ms=a.reduce((x,y)=>x+y,0);
   trace("learning.map.gesture.end",{durationMs:performance.now()-g.start,totalNodeCount:store.graph.nodes.length,visibleNodeCount:buttons.size,fps:ms?1000*a.length/ms:undefined,frameIntervalP95Ms:a[Math.ceil(a.length*.95)-1]});
  }else if(!cancel&&g.id&&!g.node)select(g.id);
 }
 const point=e=>[e.clientX-rect.left,e.clientY-rect.top];
 function previewMove(g,p){
  movePreview={id:g.id,x:g.origin.x+(p[0]-g.first[0])/v.s,y:g.origin.y+(p[1]-g.first[1])/v.s};
 }
 const begin=()=>({samples:[],start:performance.now()});
 board.onpointerdown=e=>{
  if(busy&&!miniActive||e.button!==0)return;
  if(!popup.hidden){close();return}
  if(gesture?.wheel)finish();
  if(!gesture)rect=board.getBoundingClientRect();
  board.setPointerCapture(e.pointerId);
  const p=point(e);points.set(e.pointerId,p);
  if(!gesture){
   const id=busy||verifying?null:e.target.closest?.("[data-node]")?.dataset.node,node=id&&id===armed?.move?store.graph.nodes.find(n=>n.id===id):null;
   gesture={...begin(),id,node,origin:node&&{x:node.x,y:node.y},first:p};
   if(id&&!node&&!armed){
    const g=gesture;
    g.hold=setTimeout(()=>{
     if(g!==gesture||g.drag||points.size!==1)return;
     g.held=true;select(id,true,buttons.get(id)?.getBoundingClientRect());
    },CORE.workspace.holdMs);
   }
  }else{
   clearTimeout(gesture.hold);
   if(gesture.held){gesture.held=false;close()}
   gesture.drag=true;
   if(gesture.node){movePreview=null;gesture.node=null;armed=null;queue()}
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
  e.preventDefault();if(points.size||busy&&!miniActive)return;close();
  gesture??={...begin(),wheel:true,drag:true};
  zoomAt(v,point(e),point(e),Math.exp(-e.deltaY*C.wheelFactor));queue();
  clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>finish(),C.wheelDelay);
 };
 let resizeFrame,appearance;
 const observer=new ResizeObserver(()=>{
  if(host.hidden||disposed)return;
  if(surface===inDock()&&rect&&board.clientWidth===Math.round(w)&&board.clientHeight===Math.round(h)&&Math.abs(board.getBoundingClientRect().top-rect.top)<1&&Math.abs(board.getBoundingClientRect().left-rect.left)<1)return;
  if(!resizeFrame)resizeFrame=requestAnimationFrame(()=>{
   resizeFrame=0;if(!disposed&&!host.hidden){finish(true);resize()}
  });
 });
 observer.observe(board);observer.observe(header);
 const theme=new MutationObserver(resize);theme.observe(document.documentElement,{attributes:true,attributeFilter:["style","lang"]});
 const outside=e=>{if(!popup.contains(e.target)&&!board.contains(e.target))close()};
 document.addEventListener("pointerdown",outside);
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
   observer.disconnect();theme.disconnect();document.removeEventListener("pointerdown",outside);
   cancelAnimationFrame(frame);frame=0;host.hidden=true;
  },
  resume(onRefreshed=()=>{}){
   host.hidden=false;
   observer.observe(board);observer.observe(header);
   theme.observe(document.documentElement,{attributes:true,attributeFilter:["style","lang"]});
   document.addEventListener("pointerdown",outside);
   // The parked canvas retains pixels and node positions. ResizeObserver handles geometry changes.
   if(!appearance||appearance.dirty||appearance.lang!==document.documentElement.lang||
      appearance.style!==document.documentElement.style.cssText||appearance.ratio!==devicePixelRatio)resize();
   reconcileVisible(onRefreshed);
  },
  back(){if(!popup.hidden)close();else if(!busy)list()},destroy(){
  disposed=true;for(const d of attachmentDialogs)if(d.open)d.close();clearTimeout(miniTimer);close();finish(true);save();observer.disconnect();theme.disconnect();document.removeEventListener("pointerdown",outside);cancelAnimationFrame(resizeFrame);cancelAnimationFrame(frame);host.remove();
 }};
 function reconcileVisible(onRefreshed=()=>{}){
   const ticket=++refreshId;verifying=true;host.dataset.verifying="true";queue();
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
