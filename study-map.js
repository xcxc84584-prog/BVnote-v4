import {CORE} from "./linkcore.js?v=0132";
import {limits as C,zoomAt,arrange} from "./study-model.js?v=0132";
const element=(tag,cls="")=>Object.assign(document.createElement(tag),{className:cls});
const events={add:"learning.node.create",copy:"learning.node.copy",remove:"learning.node.delete",rename:"learning.node.rename",move:"learning.node.move",link:"learning.node.link",layout:"learning.map.arrange",undo:"learning.map.undo"};
const midpoint=([a,b=a])=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const distance=([a,b=a])=>Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]));
export function mountMap({store,t,record,menu,edit,leave,chat,active,allowDelete}){
 const start=performance.now(),chainId=crypto.randomUUID(),key="study.view."+store.key;
 const host=element("section"),board=element("div","studyBoard"),canvas=element("canvas"),layer=element("div","studyLayer"),info=element("div","studyInfo"),scale=element("div","studyScale"),popup=element("div","studyPopup");
 host.id="studyMap";popup.hidden=true;board.append(canvas,layer);host.append(board,info,scale,popup);document.body.append(host);
 const ctx=canvas.getContext("2d"),buttons=new Map(),points=new Map(),header=menu.closest("header");
 const v={s:1,x:0,y:0,grid:true,curve:false,edit:false};
 let restored=false;
 try{
  const saved=JSON.parse(localStorage.getItem(key));
  if(saved&&[saved.x,saved.y,saved.s].every(Number.isFinite)&&saved.s>=C.min&&saved.s<=C.max){Object.assign(v,saved);restored=true}
 }catch{}
 let w,h,rect,frame,gesture,wheelTimer,busy=false,armed=null,undo=null,disposed=false,ink;
 const trace=(event,extra={})=>record(extra.ok===false?"error":"ui",event,{chainId,repositoryId:store.graph.nodes[0].id,repositoryType:"LEARNING",...extra,durationMs:extra.durationMs===undefined?undefined:Math.round(extra.durationMs)});
 const save=()=>{try{localStorage.setItem(key,JSON.stringify(v))}catch{trace("learning.map.restore",{ok:false})}};
 const formatter=new Intl.NumberFormat(document.documentElement.lang,{style:"percent"});
 const percent=()=>formatter.format(v.s);
 const byId=id=>store.rows.get(id);
 function draw(){
  frame=0;if(disposed)return;
  const {nodes,links}=store.graph;
  const index=new Map(),visible=new Set(),s=v.s;
  layer.style.transform="translate("+v.x+"px,"+v.y+"px) scale("+s+")";
  ctx.clearRect(0,0,w,h);ctx.strokeStyle=ink;ctx.lineWidth=1.5;
  board.classList.toggle("grid",v.grid);
  edit.setAttribute("aria-pressed",String(v.edit));
  scale.textContent=percent();
  info.textContent=armed?t(armed.link?"studyTarget":"studyMove"):byId(nodes[0].id).name+"\n"+t("studyNodes")+" · "+nodes.length;
  for(const n of nodes){
   const x=n.x*s+v.x,y=n.y*s+v.y;
   index.set(n.id,[x,y]);
   if(x< -C.width*s||x>w+C.width*s||y< -C.height*s||y>h+C.height*s)continue;
   visible.add(n.id);
   let b=buttons.get(n.id);
   if(!b){
    b=element("button");b.dataset.node=n.id;if(!n.parent)b.dataset.root="";
    b.style.width=C.width+"px";b.style.height=C.height+"px";
    b.onclick=e=>{if(e.detail===0)select(n.id)};
    layer.append(b);buttons.set(n.id,b);
   }
   const name=byId(n.id).name;
   if(b.title!==name)b.title=b.textContent=name;
   if(b.worldX!==n.x||b.worldY!==n.y){
    b.worldX=n.x;b.worldY=n.y;
    b.style.transform="translate("+(n.x-C.width/2)+"px,"+(n.y-C.height/2)+"px)";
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
  const {nodes}=store.graph;
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const n of nodes){left=Math.min(left,n.x);right=Math.max(right,n.x);top=Math.min(top,n.y);bottom=Math.max(bottom,n.y)}
  v.s=fit?Math.max(C.min,Math.min(1,(w-C.margin)/(right-left+C.width),(h-C.margin)/(bottom-top+C.height))):1;
  v.x=(w-(left+right)*v.s)/2;v.y=(h-(top+bottom)*v.s)/2;queue();save();
 }
 function resize(){
  host.style.setProperty("--study-top",header.getBoundingClientRect().bottom+"px");
  rect=board.getBoundingClientRect();w=rect.width;h=rect.height;
  const d=Math.min(devicePixelRatio,2);
  if(canvas.width!==Math.floor(w*d)||canvas.height!==Math.floor(h*d)){
   canvas.width=w*d;canvas.height=h*d;
   canvas.style.width=w+"px";canvas.style.height=h+"px";
  }
  ctx.setTransform(d,0,0,d,0,0);
  ink=getComputedStyle(board).getPropertyValue("--border").trim()||getComputedStyle(board).color;queue();
 }
 let unlockTimer,refreshId=0;
 const close=()=>{clearTimeout(unlockTimer);popup.hidden=true};
 function show(items,title){
  close();popup.replaceChildren();popup.hidden=false;
  const delay=title?CORE.workspace.contextActivationDelayMs:0;
  const readyAt=performance.now()+delay;
  if(title){const label=element("strong");label.textContent=title;popup.append(label)}
  for(const [label,action] of items){
   const b=element("button");b.textContent=label;
   b.disabled=!!delay;
   b.onclick=()=>{
    if(popup.hidden||busy||!active()||performance.now()<readyAt)return;
    close();action();
   };
   popup.append(b);
  }
  if(delay)unlockTimer=setTimeout(()=>{
   for(const b of popup.querySelectorAll("button"))b.disabled=false;
  },delay);
 }
 async function run(op,fn){
  if(busy||!active())return;
  refreshId++;busy=true;const began=performance.now();
  try{
   await fn();if(disposed)return;
   if(op!=="layout")undo=null;
   trace(events[op],{ok:true,durationMs:performance.now()-began});queue();
  }catch(e){trace(events[op],{ok:false});if(!disposed){alert(t(e.message==="studyConflict"?e.message:"failed"));leave()}}
  finally{busy=false}
 }
 function change(op,fn){
  const next=structuredClone(store.graph);fn(next);
  return run(op,()=>store.commit(next));
 }
 function select(id){
  if(busy||!active())return;
  const n=store.graph.nodes.find(n=>n.id===id),row=byId(id);
  if(!v.edit){trace("learning.chat.open",{nodeId:id});chat(row,chainId);return}
  if(armed?.link){
   const a=armed.link;armed=null;queue();
   if(a!==id)void change("link",g=>{
    const i=g.links.findIndex(pair=>pair.includes(a)&&pair.includes(id));
    if(i<0)g.links.push([a,id]);else g.links.splice(i,1);
   });
   return;
  }
  armed=null;
  const ask=(key,parent,initial="")=>{
   const name=prompt(t(key),initial)?.trim();if(!name)return;
   if(key==="studyRename")void run("rename",()=>store.rename(id,name));
   else void run(key==="studyCopy"?"copy":"add",()=>store.add(name,parent));
  };
  const items=[[t("studyChild"),()=>ask("studyChild",id)]];
  if(n.parent)items.push([t("studyPeer"),()=>ask("studyPeer",n.parent)]);
  items.push([t("studyRename"),()=>ask("studyRename",null,row.name)],[t("studyMove"),()=>{armed={move:id};queue()}],
   [t("studyCopy"),()=>ask("studyCopy",n.parent||id,row.name)],[t("studyLink"),()=>{armed={link:id};queue()}]);
  if(n.parent)items.push([t("studyDelete"),()=>{
   const count=store.graph.nodes.filter(m=>m.parent===id).length;
   if(allowDelete()&&confirm(row.name+"\n"+t("studyWarn")+"\n"+t("studyChild")+" · "+count))void run("remove",()=>store.remove(id));
  }]);
  show(items,row.name);
 }
 function tools(){
  const items=[[t("studyToList"),leave],[t("studyFit"),()=>center(true)],["100%",()=>center(false)],
   [t("studyZoom")+" ›",()=>{
    show([["‹ "+t("study"),tools]]);
    const input=element("input");Object.assign(input,{type:"range",min:C.min,max:C.max,step:C.step,value:v.s});
    input.setAttribute("aria-label",t("studyZoom"));
    input.oninput=()=>{zoomAt(v,[w/2,h/2],[w/2,h/2],input.value/v.s);queue()};input.onchange=save;popup.append(input);
   }],
   [t("studyArrange"),()=>{undo=structuredClone(store.graph.nodes);void change("layout",g=>{arrange(g.nodes)}).then(()=>center(true))}],
   [(v.grid?"✓ ":"")+t("studyGrid"),()=>{v.grid=!v.grid;queue();save()}],
   [t("studyStyle")+" ›",()=>show([["‹ "+t("study"),tools],[(v.curve?"✓ ":"")+t("studyCurve"),()=>{v.curve=!v.curve;save();queue()}]])]];
  if(undo)items.push([t("studyUndo"),()=>change("undo",g=>{g.nodes=undo})]);
  show(items);
 }
 menu.onclick=()=>{if(!busy)popup.hidden?tools():close()};
 edit.onclick=()=>{if(busy)return;close();armed=null;v.edit=!v.edit;trace("learning.map.mode.change",{edit:v.edit});queue();save()};
 function finish(cancel=false){
  const g=gesture;if(!g)return;
  gesture=null;points.clear();clearTimeout(wheelTimer);
  if(g.node){
   const {x,y}=g.node;
   Object.assign(g.node,g.origin);armed=null;queue();
   if(!cancel&&g.drag)void change("move",graph=>Object.assign(graph.nodes.find(n=>n.id===g.id),{x,y}));
  }
  if(g.drag){
   save();const a=g.samples.sort((x,y)=>x-y),ms=a.reduce((x,y)=>x+y,0);
   trace("learning.map.gesture.end",{durationMs:performance.now()-g.start,totalNodeCount:store.graph.nodes.length,visibleNodeCount:buttons.size,fps:ms?1000*a.length/ms:undefined,frameIntervalP95Ms:a[Math.ceil(a.length*.95)-1]});
  }else if(!cancel&&g.id&&!g.node)select(g.id);
 }
 const point=e=>[e.clientX-rect.left,e.clientY-rect.top];
 const begin=()=>({samples:[],start:performance.now()});
 board.onpointerdown=e=>{
  if(busy||e.button!==0)return;
  if(!popup.hidden){close();return}
  if(gesture?.wheel)finish();
  board.setPointerCapture(e.pointerId);
  const p=point(e);points.set(e.pointerId,p);
  if(!gesture){
   const id=e.target.dataset.node,node=id&&id===armed?.move?store.graph.nodes.find(n=>n.id===id):null;
   gesture={...begin(),id,node,origin:node&&{x:node.x,y:node.y},first:p};
  }else{
   gesture.drag=true;
   if(gesture.node){Object.assign(gesture.node,gesture.origin);gesture.node=null;queue()}
  }
 };
 board.onpointermove=e=>{
  if(!points.has(e.pointerId))return;
  const before=[...points.values()],p=point(e),g=gesture;
  if(!g.drag&&Math.hypot(p[0]-g.first[0],p[1]-g.first[1])<C.tap)return;
  g.drag=true;points.set(e.pointerId,p);
  const after=[...points.values()];
  if(g.node){g.node.x=g.origin.x+(p[0]-g.first[0])/v.s;g.node.y=g.origin.y+(p[1]-g.first[1])/v.s}
  else zoomAt(v,midpoint(before),midpoint(after),distance(after)/distance(before));
  queue();
 };
 board.onpointerup=e=>{if(points.delete(e.pointerId)&&!points.size)finish()};
 board.onpointercancel=board.onlostpointercapture=e=>{if(points.has(e.pointerId))finish(true)};
 board.onwheel=e=>{
  e.preventDefault();if(points.size||busy)return;
  gesture??={...begin(),wheel:true,drag:true};
  zoomAt(v,point(e),point(e),Math.exp(-e.deltaY*C.wheelFactor));queue();
  clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>finish(),C.wheelDelay);
 };
 const observer=new ResizeObserver(()=>{
  if(host.hidden||disposed)return;
  if(board.clientWidth===Math.round(w)&&board.clientHeight===Math.round(h)&&header.getBoundingClientRect().bottom===rect.top)return;
  finish(true);resize();
 });
 observer.observe(board);observer.observe(header);
 const theme=new MutationObserver(resize);theme.observe(document.documentElement,{attributes:true,attributeFilter:["style","lang"]});
 const outside=e=>{if(!popup.contains(e.target)&&!menu.contains(e.target)&&!board.contains(e.target))close()};
 document.addEventListener("pointerdown",outside);
 resize();if(!restored)center(true);cancelAnimationFrame(frame);draw();
 trace(restored?"learning.map.restore":"learning.map.open",{totalNodeCount:store.graph.nodes.length,visibleNodeCount:buttons.size,durationMs:performance.now()-start});
 return {get busy(){return busy},
  suspend(){
   refreshId++;close();finish(true);armed=null;
   observer.disconnect();theme.disconnect();document.removeEventListener("pointerdown",outside);
   cancelAnimationFrame(frame);frame=0;host.hidden=true;
  },
  resume(){
   host.hidden=false;
   observer.observe(board);observer.observe(header);
   theme.observe(document.documentElement,{attributes:true,attributeFilter:["style","lang"]});
   document.addEventListener("pointerdown",outside);
   resize();
   const ticket=++refreshId;
   const valid=()=>!disposed&&!host.hidden&&ticket===refreshId&&active()&&!busy;
   requestAnimationFrame(async()=>{
    if(!valid())return;
    try{
     if(await store.refresh(()=>valid()&&!gesture)){
      undo=null;armed=null;close();queue();
     }
    }catch{
     if(valid()){trace("learning.map.restore",{ok:false});leave()}
    }
   });
  },
  back(){if(!popup.hidden)close();else if(!busy)leave()},destroy(){
  disposed=true;close();finish(true);save();observer.disconnect();theme.disconnect();document.removeEventListener("pointerdown",outside);cancelAnimationFrame(frame);host.remove();menu.onclick=edit.onclick=null;
 }};
}
