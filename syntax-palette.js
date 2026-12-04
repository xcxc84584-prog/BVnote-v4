import {CORE} from "./linkcore.js?v=0087";
const C=CORE.syntax;
const lum=rgb=>rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
export const contrastRatio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
function hsl(h,s,l){const a=s*Math.min(l,1-l);return [0,8,4].map(n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1))))})}
export function syntaxPalette(rgb){const [r,g,b]=rgb.map(v=>v/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;let hue=d?(max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4)*60:0;const white=[255,255,255],black=[0,0,0],fg=contrastRatio(rgb,white)>=contrastRatio(rgb,black)?white:black;return Object.fromEntries(Object.entries(C.roles).map(([role,offset])=>{let c=hsl((hue+offset)%360,C.saturation,C.lightness);for(let i=0;i<C.adjustSteps&&contrastRatio(rgb,c)<C.contrast;i++)c=c.map((v,k)=>Math.round(v+(fg[k]-v)/4));if(contrastRatio(rgb,c)<C.contrast)c=fg;return ["syntax-"+role,c]}))}
