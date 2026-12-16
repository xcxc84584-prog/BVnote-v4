import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {portalMarkup,portalCSS,standalonePortal,setBrandProgress,updateBrandFavicon} from "../brand-logo.js";
import {derive} from "../palette.js";
import {CORE} from "../linkcore.js";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
test("canonical 19 Portal V2 replaces every product brand surface",()=>{
 const names=new Set();
 for(const f of ["index.html","database/index.html","privacy.html","terms.html"]){
  const html=read(f),marks=[...html.matchAll(/<svg[^>]*data-portal-logo="([^"]+)"[^>]*>[\s\S]*?<\/svg>/g)];
  assert.equal(marks.length,f==="index.html"?3:f==="database/index.html"?2:1);
  for(const [mark,id] of marks){assert(!names.has(id));names.add(id);assert.equal((mark.match(/class="portal-facet"/g)||[]).length,6);assert.match(mark,/portal-index-inner/);assert.match(mark,/portal-core/);assert.match(mark,/viewBox="0 0 200 200"/)}
  assert.doesNotMatch(html,/brandDiamond|<img[^>]+logo\.svg/);
 }
 assert.equal(read("logo.svg"),standalonePortal()+"\n");
 assert(read("style.css").includes(portalCSS));
 assert.doesNotMatch(portalCSS,/rotate\(|animation:.*(?:static|paused)/);
 assert.match(portalCSS,/prefers-reduced-motion:reduce/);
 assert.match(portalMarkup("test"),/aria-hidden="true"/);
 assert.match(portalMarkup("test",{label:true}),/aria-label="Cluster Note"/);
});
test("all numbered and custom palettes reach the same standalone mark",()=>{
 let href="",writes=0;
 const doc={querySelector:()=>({getAttribute:()=>href,setAttribute:(_,v)=>{href=v;writes++}})};
 const palette=[...CORE.palette.presets.map(([id,bg])=>derive(bg.slice(1).match(/../g).map(v=>parseInt(v,16)),id)),derive([241,100,30]),derive([20,43,65])];
 for(const colors of palette){
  updateBrandFavicon(colors,doc);
  const svg=decodeURIComponent(href.slice("data:image/svg+xml,".length));
  assert(svg.includes("--bg:"+colors.bg));assert(svg.includes("--border:"+colors.border));assert(svg.includes("--text:"+colors.text));
  const prev=writes;updateBrandFavicon(colors,doc);assert.equal(writes,prev);
 }
 assert.doesNotThrow(()=>updateBrandFavicon({},{}));
 assert(!standalonePortal({bg:'"><script>'}).includes("<script>"));
});
test("real progress controls six facets; unknown progress never claims completion",()=>{
 const pending=Array(6).fill(false),svg={dataset:{},querySelectorAll:()=>pending.map((_,i)=>({toggleAttribute:(_,v)=>pending[i]=v}))};
 setBrandProgress(svg,null);assert.equal(svg.dataset.portalMode,"loading");
 setBrandProgress(svg,2,6);assert.deepEqual(pending,[false,false,true,true,true,true]);
 setBrandProgress(svg,0);assert(pending.every(Boolean));
 setBrandProgress(svg,6,6);assert.equal(svg.dataset.portalMode,"idle");assert(pending.every(v=>!v));
 setBrandProgress(svg,1,2);assert.equal(svg.dataset.portalMode,"loading");
});
