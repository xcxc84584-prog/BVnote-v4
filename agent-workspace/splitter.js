export function clampExplorerWidth(width,ratio,c){
 const available=Math.max(1,width-c.minEditorPx-c.splitterPx),min=Math.min(available,Math.max(c.minExplorerPx,width*c.minRatio)),max=Math.max(min,Math.min(width*c.maxRatio,available));
 return Math.max(min,Math.min(max,width*ratio));
}
export function createExplorerSplitter(body,handle,{config:c,record,onResize}){
 let ratio=c.defaultRatio,drag=null,raf=0,next=null;
 try{const raw=localStorage.getItem(c.storageKey);if(raw!==null&&Number.isFinite(Number(raw)))ratio=Math.max(c.minRatio,Math.min(c.maxRatio,Number(raw)))}catch{}
 handle.tabIndex=0;handle.setAttribute("role","separator");handle.setAttribute("aria-orientation","vertical");
 function layout(){const width=body.clientWidth;if(!width)return;const px=clampExplorerWidth(width,ratio,c);body.style.setProperty("--aw-explorer-width",px+"px");handle.setAttribute("aria-valuenow",String(Math.round(px/width*100)));onResize()}
 function apply(x){const r=body.getBoundingClientRect();if(r.width){ratio=Math.max(c.minRatio,Math.min(c.maxRatio,(x-r.left)/r.width));layout()}}
 function save(start){try{localStorage.setItem(c.storageKey,String(ratio))}catch{}record({operation:"explorer.resize",ok:true,ratio,durationMs:Math.round(performance.now()-start)})}
 handle.addEventListener("pointerdown",e=>{if(e.button!==0)return;e.preventDefault();drag={id:e.pointerId,start:performance.now()};handle.setPointerCapture(e.pointerId);body.dataset.resizing="true"});
 handle.addEventListener("pointermove",e=>{if(drag?.id!==e.pointerId)return;next=e.clientX;if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(drag)apply(next)})});
 function finish(e){if(drag?.id!==e.pointerId)return;if(raf){cancelAnimationFrame(raf);raf=0;if(e.type==="pointerup")apply(e.clientX)}save(drag.start);drag=null;delete body.dataset.resizing}
 for(const name of ["pointerup","pointercancel","lostpointercapture"])handle.addEventListener(name,finish);
 handle.addEventListener("keydown",e=>{if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;e.preventDefault();const start=performance.now();ratio=e.key==="Home"?c.minRatio:e.key==="End"?c.maxRatio:Math.max(c.minRatio,Math.min(c.maxRatio,ratio+(e.key==="ArrowLeft"?-1:1)*c.keyboardStepPx/Math.max(body.clientWidth,1)));layout();save(start)});
 handle.addEventListener("dblclick",()=>{ratio=c.defaultRatio;layout();save(performance.now())});
 body.style.setProperty("--aw-splitter-width",c.splitterPx+"px");return {layout};
}
