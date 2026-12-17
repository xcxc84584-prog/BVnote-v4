import {updateBrandFavicon} from "./brand-logo.js?v=0150";
import {CORE} from "./linkcore.js?v=0150";
import {syntaxPalette} from "./syntax-palette.js?v=0150";
import {beginInteraction,finishInteraction,observeFrame} from "./foreground-performance.js?v=0150";
const cfg=CORE.palette;
const clamp=x=>Math.max(0,Math.min(1,x));
export function hsvToRGB(h,s,v){return [5,3,1].map(n=>{let k=(n+h/60)%6;return Math.round(255*(v-v*s*Math.max(0,Math.min(k,4-k,1))))})}
export function rgbToHSV(rgb){const [r,g,b]=rgb.map(v=>v/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;let h=0;if(d)h=max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4;return [h*60,max?d/max:0,max]}
const lum=rgb=>rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
const css=a=>"rgb("+a.join(",")+")";
const mixRGB=(base,target,ratio)=>base.map((v,i)=>Math.round(v*(1-ratio)+target[i]*ratio));
const fromHex=hex=>hex.slice(1).match(/../g).map(pair=>parseInt(pair,16));
const presets=new Map(cfg.presets.map(([id,bg,surface,text,accent])=>[id,{bg,surface,text,accent}]));
const equalRGB=(a,b)=>a.every((v,i)=>v===b[i]);
const validRGB=rgb=>Array.isArray(rgb)&&rgb.length===3&&rgb.every(n=>Number.isInteger(n)&&n>=0&&n<=255);

export function derive(rgb,presetId){
 const preset=presets.get(presetId),black=[0,0,0],white=[255,255,255];
 const fallback=contrast(rgb,white)>contrast(rgb,black)?white:black;
 const fg=preset?fromHex(preset.text):fallback;
 const readable=(base,ratio)=>{
  let color=mixRGB(base,fg,ratio);
  while(ratio>.001&&contrast(color,fg)<4.5){ratio/=2;color=mixRGB(base,fg,ratio)}
  return contrast(color,fg)>=4.5?color:base;
 };
 const panel=preset?fromHex(preset.surface):readable(rgb,CORE.mix.surface);
 const hover=readable(preset?panel:rgb,CORE.mix.hover);
 const accent=preset?fromHex(preset.accent):mixRGB(rgb,fg,CORE.mix.border);
 const backgroundLight=[rgb,panel,hover].map(lum);
 const legibleAgainstAll=(color,threshold)=>{const light=lum(color);return backgroundLight.every(base=>(Math.max(base,light)+.05)/(Math.min(base,light)+.05)>=threshold)};
 function accessibleColor(threshold){
  for(let step=0;step<=10;step++){
   const color=mixRGB(accent,fg,step/10);
   if(legibleAgainstAll(color,threshold))return color;
  }
  return fg;
 }
 return {bg:css(rgb),surface:css(panel),hover:css(hover),border:css(accessibleColor(3)),text:css(fg),muted:css(accessibleColor(4.5))};
}
function restorePalette(){
 try{
  const raw=localStorage.getItem(CORE.keys.palette);
  if(raw===null)return {rgb:CORE.defaultRGB,source:"default",ok:true};
  const saved=JSON.parse(raw);
  if(validRGB(saved))return {rgb:saved,source:"custom",ok:true};
  if(saved&&presets.has(saved.preset)){
   const rgb=fromHex(presets.get(saved.preset).bg);
   const previous=cfg.previousBackgrounds[saved.preset];
   if(validRGB(saved.rgb)&&(equalRGB(rgb,saved.rgb)||(previous&&equalRGB(fromHex(previous),saved.rgb))))return {rgb,preset:saved.preset,source:"preset",ok:true};
  }
  if(validRGB(saved?.rgb))return {rgb:saved.rgb,source:"custom",ok:true};
 }catch{}
 return {rgb:CORE.defaultRGB,source:"default",ok:false};
}
export function readPalette(){return restorePalette().rgb}
export function applyPalette(rgb,preset){
 if(!rgb)({rgb,preset}=restorePalette());
 const colors={...derive(rgb,preset),...Object.fromEntries(Object.entries(syntaxPalette(rgb)).map(([k,v])=>[k,css(v)]))};
 for(const [k,val] of Object.entries(colors))document.documentElement.style.setProperty("--"+k,val);
 updateBrandFavicon(colors);
}
function publish(rgb,preset){
 applyPalette(rgb,preset);
 if(typeof document.dispatchEvent==="function")document.dispatchEvent(new Event("palettechange"));
}
function persist(rgb,preset){
 localStorage.setItem(CORE.keys.palette,JSON.stringify(preset?{rgb,preset}:rgb));
}

// The same picker serves both custom drafts and the standalone palette tests.
export function initPalette({initial=readPalette(),onPreview=rgb=>publish(rgb),onCommit=rgb=>{try{persist(rgb)}catch{}}}={}){
 let [h,s,v]=rgbToHSV(initial),current=[...initial],drag=null,timer=null,dirty=false;
 const p=document.querySelector("#plane"),dot=document.querySelector("#dot"),hue=document.querySelector("#hue"),inputs=["R","G","B"].map(k=>document.querySelector("#rgb"+k));
 function paint(skip=-1){
  inputs.forEach((el,i)=>{if(i!==skip)el.value=String(current[i])});
  p.style.background="linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl("+h+",100%,50%))";
  dot.style.left=s*100+"%";dot.style.top=(1-v)*100+"%";hue.value=String(Math.floor(h));
 }
 function flush(){
  clearTimeout(timer);timer=null;
  if(!dirty)return;
  dirty=false;onCommit(current);
 }
 function render(skip=-1){
  const next=hsvToRGB(h,s,v);
  if(!equalRGB(next,current)){current=next;dirty=true;onPreview(current)}
  paint(skip);
 }
 function schedule(){
  clearTimeout(timer);
  if(dirty)timer=setTimeout(flush,cfg.persistDelayMs);
 }
 function sync(rgb){current=[...rgb];[h,s,v]=rgbToHSV(rgb);paint()}
 function pick(e){const r=p.getBoundingClientRect();if(!r.width||!r.height)return;s=clamp((e.clientX-r.left)/r.width);v=1-clamp((e.clientY-r.top)/r.height);render()}
 p.addEventListener("pointerdown",e=>{if(e.button!==0||drag!==null)return;e.preventDefault();clearTimeout(timer);drag=e.pointerId;try{p.setPointerCapture(drag)}catch{}pick(e)});
 window.addEventListener("pointermove",e=>{if(e.pointerId===drag)pick(e)});
 window.addEventListener("pointerup",e=>{if(e.pointerId===drag){pick(e);drag=null;flush()}});
 window.addEventListener("pointercancel",e=>{if(e.pointerId===drag){drag=null;flush()}});
 p.addEventListener("keydown",e=>{
  if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
  e.preventDefault();
  s=clamp(s+(e.key==="ArrowRight"?cfg.rgbStep:e.key==="ArrowLeft"?-cfg.rgbStep:0));
  v=clamp(v+(e.key==="ArrowUp"?cfg.rgbStep:e.key==="ArrowDown"?-cfg.rgbStep:0));
  render();schedule();
 });
 hue.addEventListener("input",()=>{h=Number(hue.value);render();schedule()});
 hue.addEventListener("change",flush);
 inputs.forEach((el,i)=>{
  function input(commit){
   const raw=el.value.trim();
   if(raw&&Number.isFinite(Number(raw))){
    const rgb=[...current];rgb[i]=Math.max(0,Math.min(255,Math.round(Number(raw))));
    const [nh,ns,nv]=rgbToHSV(rgb);if(ns>0&&nv>0)h=nh;s=ns;v=nv;
    render(commit?-1:i);
   }else if(commit)paint();
   if(commit)flush();else schedule();
  }
  el.addEventListener("input",()=>input(false));
  el.addEventListener("change",()=>input(true));
  el.addEventListener("blur",()=>input(true));
  el.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();input(true);el.blur()}});
 });
 paint();
 if(arguments.length===0)publish(current);
 return {sync,flush(){drag=null;flush()}};
}

export function initPaletteDialog({t,record}){
 const get=id=>document.getElementById(id);
 const dialog=get("paletteDialog"),title=get("paletteTitle"),grid=get("paletteGrid"),presetPanel=get("palettePresets"),customPanel=get("paletteCustomPanel"),customButton=get("paletteCustomize"),back=get("paletteBack");
 const {widthPx,gapPx,radiusPx,previewRatio,buttonPx}=cfg.layout;
 for(const [key,value] of Object.entries({width:widthPx+"px",gap:gapPx+"px",radius:radiusPx+"px",ratio:previewRatio,button:buttonPx+"px"}))dialog.style.setProperty("--palette-"+key,value);
 const restoreStarted=performance.now();
 let {rgb,preset,source,ok}=restorePalette(),picker,customChain,openChainId,applyMs=0,applyOK=true;
 const restore={ok,source,durationMs:Math.round(performance.now()-restoreStarted)};
 let pendingRestore=true;
 function track(event,apply){
  const chain=beginInteraction(record,event);
  try{apply(chain);observeFrame(record,chain,()=>dialog.open);finishInteraction(record,chain)}
  catch{finishInteraction(record,chain,"error")}
 }
 function save(chain){
  const started=performance.now();let ok=false;
  try{persist(rgb,preset);ok=true}
  finally{record(ok?"storage":"error","palette_persist",{ok,chainId:chain.chainId,durationMs:Math.round(performance.now()-started)})}
 }
 function apply(next,id,chain){
  const started=performance.now();let ok=false;
  try{publish(next,id);rgb=next;preset=id;ok=true}
  finally{
   const duration=performance.now()-started;
   if(chain)record(ok?"ui":"error","palette_apply",{ok,chainId:chain.chainId,durationMs:Math.round(duration)});
   else{applyMs+=duration;applyOK&&=ok}
  }
 }
 const buttons=new Map();
 const selection=()=>{for(const [id,b] of buttons)b.setAttribute("aria-pressed",String(id===preset))};
 for(const [id,colors] of presets){
  const button=document.createElement("button");button.type="button";button.className="palettePreset";
  const preview=document.createElement("span");preview.className="palettePreview";preview.setAttribute("aria-hidden","true");
  for(const [key,value] of Object.entries(colors))preview.style.setProperty("--preview-"+key,value);
  preview.innerHTML='<span class="palettePreviewHead"></span><span class="palettePreviewCard"></span><span class="paletteCheck">✓</span>';
  const label=document.createElement("span");label.dataset.t="palette_"+id;label.textContent=t(label.dataset.t);
  button.append(preview,label);grid.append(button);buttons.set(id,button);
  button.onclick=()=>track("palette_preset_select",chain=>{record("ui","palette_preset_select",{preset:id,chainId:chain.chainId});apply(fromHex(colors.bg),id,chain);selection();save(chain)});
 }
 function show(isCustom){
  presetPanel.hidden=isCustom;customPanel.hidden=!isCustom;dialog.classList.toggle("paletteCustomMode",isCustom);
  title.dataset.t=isCustom?"paletteCustom":"palette";title.textContent=t(title.dataset.t);
  dialog.scrollTop=0;
 }
 function previewCustom(next){
  customChain??=beginInteraction(record,"palette_custom_adjust");
  try{apply(next,undefined)}catch{}
 }
 function commitCustom(){
  const chain=customChain;if(!chain)return;
  customChain=null;
  record(applyOK?"ui":"error","palette_apply",{ok:applyOK,chainId:chain.chainId,durationMs:Math.round(applyMs)});
  let outcome=applyOK?"complete":"error";applyMs=0;applyOK=true;
  try{save(chain)}catch{outcome="error"}
  observeFrame(record,{...chain,start:performance.now()},()=>dialog.open);
  finishInteraction(record,chain,outcome);
 }
 customButton.onclick=()=>track("palette_custom_open",()=>{
  const initialized=!!picker;
  picker??=initPalette({initial:rgb,onPreview:previewCustom,onCommit:commitCustom});
  if(initialized)picker.sync(rgb);
  show(true);back.focus({preventScroll:true});
 });
 back.onclick=()=>track("palette_presets_return",()=>{picker.flush();selection();show(false);customButton.focus({preventScroll:true})});
 dialog.addEventListener("close",()=>{picker?.flush();record("ui","palette_dialog_close",{chainId:openChainId})});
 window.addEventListener("pagehide",()=>picker?.flush());
 selection();
 return {
  open:()=>track("palette_dialog_open",chain=>{openChainId=chain.chainId;selection();show(false);dialog.showModal()}),
  recordRestore(){if(pendingRestore){pendingRestore=false;record(ok?"storage":"error","palette_restore",restore)}}
 };
}
