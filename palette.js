import {CORE} from "./linkcore.js?v=0082";
import {syntaxPalette} from "./syntax-palette.js?v=0082";
const clamp=x=>Math.max(0,Math.min(1,x));
export function hsvToRGB(h,s,v){return [5,3,1].map(n=>{let k=(n+h/60)%6;return Math.round(255*(v-v*s*Math.max(0,Math.min(k,4-k,1))))})}
export function rgbToHSV(rgb){const [r,g,b]=rgb.map(v=>v/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;let h=0;if(d)h=max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4;return [h*60,max?d/max:0,max]}
const lum=rgb=>rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
const css=a=>"rgb("+a.join(",")+")";
export function derive(rgb){const black=[0,0,0],white=[255,255,255],fg=contrast(rgb,white)>contrast(rgb,black)?white:black;const mix=a=>rgb.map((v,i)=>Math.round(v*(1-a)+fg[i]*a));const safe=a=>{let c=mix(a);while(a>.001&&contrast(c,fg)<4.5){a/=2;c=mix(a)}return contrast(c,fg)>=4.5?c:rgb};return {bg:css(rgb),surface:css(safe(CORE.mix.surface)),hover:css(safe(CORE.mix.hover)),border:css(mix(CORE.mix.border)),text:css(fg),muted:css(fg)}}
export function readPalette(){let saved;try{saved=JSON.parse(localStorage.getItem(CORE.keys.palette))}catch{}return Array.isArray(saved)&&saved.length===3&&saved.every(n=>Number.isInteger(n)&&n>=0&&n<=255)?saved:CORE.defaultRGB}
export function applyPalette(rgb=readPalette()){for(const [k,val] of Object.entries({...derive(rgb),...Object.fromEntries(Object.entries(syntaxPalette(rgb)).map(([k,v])=>[k,css(v)]))}))document.documentElement.style.setProperty("--"+k,val)}
export function initPalette(){
 const initial=readPalette();
 let [h,s,v]=rgbToHSV(initial),current=[...initial],drag=null;
 const p=document.querySelector("#plane"),dot=document.querySelector("#dot"),hue=document.querySelector("#hue"),inputs=["R","G","B"].map(k=>document.querySelector("#rgb"+k));
 function render(skip=-1){
  current=hsvToRGB(h,s,v);
  inputs.forEach((el,i)=>{if(i!==skip){el.value=String(current[i]);el.defaultValue=String(current[i])}});
  applyPalette(current);
  p.style.background="linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl("+h+",100%,50%))";
  dot.style.left=s*100+"%";dot.style.top=(1-v)*100+"%";hue.value=String(Math.floor(h));
  try{localStorage.setItem(CORE.keys.palette,JSON.stringify(current))}catch{}
  if(typeof document.dispatchEvent==="function")document.dispatchEvent(new Event("palettechange"));
 }
 function pick(e){const r=p.getBoundingClientRect();if(!r.width||!r.height)return;s=clamp((e.clientX-r.left)/r.width);v=1-clamp((e.clientY-r.top)/r.height);render()}
 p.addEventListener("pointerdown",e=>{if(e.button!==0||drag!==null)return;e.preventDefault();drag=e.pointerId;try{p.setPointerCapture(drag)}catch{}pick(e)});
 window.addEventListener("pointermove",e=>{if(e.pointerId===drag)pick(e)});
 window.addEventListener("pointerup",e=>{if(e.pointerId===drag){pick(e);drag=null}});
 window.addEventListener("pointercancel",e=>{if(e.pointerId===drag)drag=null});
 p.addEventListener("keydown",e=>{if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;e.preventDefault();s=clamp(s+(e.key==="ArrowRight"?.02:e.key==="ArrowLeft"?-.02:0));v=clamp(v+(e.key==="ArrowUp"?.02:e.key==="ArrowDown"?-.02:0));render()});
 hue.addEventListener("input",()=>{h=Number(hue.value);render()});
 inputs.forEach((el,i)=>{function apply(commit){const raw=el.value.trim();if(!raw||!Number.isFinite(Number(raw))){if(commit)render();return}const rgb=[...current];rgb[i]=Math.max(0,Math.min(255,Math.round(Number(raw))));const [nh,ns,nv]=rgbToHSV(rgb);if(ns>0&&nv>0)h=nh;s=ns;v=nv;render(commit?-1:i)}
 el.addEventListener("input",()=>apply(false));el.addEventListener("change",()=>apply(true));el.addEventListener("blur",()=>apply(true));el.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();apply(true);el.blur()}})});
 render();
}
