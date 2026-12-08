import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {createHash} from "node:crypto";
import {createServer} from "node:http";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium,firefox,webkit} from "playwright";
import {fixture} from "../Fixtures/opt02.mjs";
const root=fileURLToPath(new URL("../../",import.meta.url)), config=JSON.parse(readFileSync(new URL("../config.json",import.meta.url)));
const git=(...args)=>execFileSync("git",args,{cwd:root,maxBuffer:32*1024*1024});
assert.match(config.baseline,/^[a-f0-9]{40}$/);
const old=git("show",config.baseline+":"+config.target).toString("utf8"),next=readFileSync(resolve(root,config.target),"utf8");
const sha=s=>createHash("sha256").update(s).digest("hex");
const html=readFileSync(resolve(root,"index.html"),"utf8").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi,"");
const server=createServer((req,res)=>{try{const p=decodeURIComponent(new URL(req.url,"http://localhost").pathname);if(p==="/fixture"){res.setHeader("Content-Type","text/html");res.end(html);return}const path=resolve(root,"."+p);if(!path.startsWith(root.endsWith(sep)?root:root+sep))throw Error("invalid");const type={".js":"text/javascript",".mjs":"text/javascript",".svg":"image/svg+xml",".css":"text/css"}[extname(path)];if(!type)throw Error("invalid");res.setHeader("Content-Type",type);res.end(readFileSync(path))}catch{res.statusCode=404;res.end()}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const base="http://127.0.0.1:"+server.address().port;
const report={baseline:config.baseline,target:config.target,beforeBytes:Buffer.byteLength(old),afterBytes:Buffer.byteLength(next),engines:[]};
try{
for(const [name,engine] of Object.entries({chromium,firefox,webkit})){
 const browser=await engine.launch({headless:true});try{
 const page=await browser.newPage({viewport:config.viewports[1],reducedMotion:"reduce"});
 await page.route("**/*",route=>route.request().url().startsWith(base+"/")?route.continue():route.abort());
 await page.goto(base+"/fixture");
 // Keep the ordered effective declarations. Earlier declarations with the same
 // selector, condition and property are dominated by later declarations with the
 // same priority. CSSOM expands shorthands and rejects unsupported values.
 const canonical=css=>page.evaluate(css=>{
   const style=document.createElement("style");style.textContent=css;document.head.append(style);
   const stream=[];function walk(rules,context=[]){for(const rule of rules){
     if(rule.selectorText!==undefined&&rule.style){for(const property of Array.from(rule.style)){const priority=rule.style.getPropertyPriority(property);stream.push({key:JSON.stringify([context,rule.selectorText,property,priority]),value:rule.style.getPropertyValue(property)})}}
     else if(rule.conditionText!==undefined&&rule.cssRules)walk(rule.cssRules,[...context,[rule.type,rule.conditionText]]);
     else stream.push({opaque:rule.cssText,context});
   }}walk(style.sheet.cssRules);style.remove();const seen=new Set(),kept=[];for(let i=stream.length-1;i>=0;i--){const r=stream[i];if(r.key){if(seen.has(r.key))continue;seen.add(r.key)}kept.push(r)}return kept.reverse()
 },css);
 const a=await canonical(old),b=await canonical(next);assert.equal(sha(JSON.stringify(a)),sha(JSON.stringify(b)),name+" canonical cascade differs");
 const negative=await canonical(old+"\nbody{color:rgb(255,0,1)!important}");assert.notEqual(sha(JSON.stringify(a)),sha(JSON.stringify(negative)),name+" negative control");
 let cases=0,nodes=0,visualCases=0;const hashes=[];
 // All six actual translations, palette API, responsive boundaries, and dynamic UI fixtures.
 for(const [i,locale] of config.locales.entries()){
   await page.setViewportSize(config.viewports[i%config.viewports.length]);
   await page.goto(base+"/fixture");
   await page.evaluate(async({locale,rgb,fixture})=>{localStorage.setItem("cluster-note.locale",locale);document.documentElement.dataset.boot="ready";const wrap=document.createElement("div");wrap.id="ddm-fixture";wrap.innerHTML=fixture;document.body.append(wrap);const {applyLanguage}=await import("/language.js");applyLanguage();const {applyPalette}=await import("/palette.js");applyPalette(rgb)}, {locale,rgb:config.palettes[i%config.palettes.length],fixture});
   const candidateStyle=await page.addStyleTag({content:old}),stabilize=await page.addStyleTag({content:"*{animation:none!important;transition:none!important;caret-color:transparent!important}"});
   for(const scenario of config.scenarios){
     await page.evaluate(s=>{document.body.dataset.page=["menus","dialogs","manage"].includes(s)?"home":s;for(const e of document.querySelectorAll("main>section"))e.hidden=e.id!==document.body.dataset.page;for(const e of document.querySelectorAll("header nav"))e.hidden=s!=="menus";for(const e of document.querySelectorAll("dialog")){e.removeAttribute("open");if(s==="dialogs"&&["paletteDialog","repoDialog","permissionManagerDialog","localPSDialog","aiAgentConfigDialog"].includes(e.id))e.setAttribute("open","")}document.querySelector(".repoTableDirectory").dataset.management=s==="manage"?"delete":"";document.querySelector("#ddm-fixture").hidden=!["home","workspace","manage"].includes(s)},scenario);
     await page.evaluate(()=>document.activeElement?.blur());
     const snap=()=>page.evaluate(async()=>{
       const records=Array.from(document.querySelectorAll("*"),e=>{const rect=e.getBoundingClientRect(),styles=["", "::before","::after"].map(p=>{const cs=getComputedStyle(e,p||null);return Array.from(cs,k=>[k,cs.getPropertyValue(k)])});return [e.tagName,e.id,[rect.x,rect.y,rect.width,rect.height,e.scrollWidth,e.scrollHeight],styles]});
       const hash=async v=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(v)))),b=>b.toString(16).padStart(2,"0")).join("");
       return {count:records.length,hash:await hash(records),elements:await Promise.all(records.map(async r=>({element:r.slice(0,3),hash:await hash(r)})))}
     });
     const set=css=>candidateStyle.evaluate((e,v)=>e.textContent=v,css);
     await set(old);
     if(scenario==="menus"){const item=page.locator("#settings");if(await item.isVisible()){await item.hover();await page.keyboard.press("Tab")}}
     await page.evaluate(()=>document.fonts.ready);
     const x=await snap(),visual=scenario==="home";
     const picture=visual?sha(await page.screenshot({animations:"disabled"})):null;
     await set(next);const y=await snap();if(x.hash!==y.hash){const i=x.elements.findIndex((v,j)=>v.hash!==y.elements[j]?.hash);throw Error(name+" "+locale+" "+scenario+" element "+JSON.stringify(x.elements[i])+" != "+JSON.stringify(y.elements[i]))}
     if(visual){assert.equal(sha(await page.screenshot({animations:"disabled"})),picture,name+" "+locale+" home screenshot mismatch");visualCases++}
     cases++;nodes+=x.count;hashes.push(x.hash)
   }
   await stabilize.evaluate(e=>e.remove());await candidateStyle.evaluate(e=>e.remove());
 }
 report.engines.push({name,cases,nodes,visualCases,canonicalDeclarations:a.length,hash:sha(hashes.join(""))});
 }finally{await browser.close()}
}
console.log(JSON.stringify({event:"ddm.det",chainId:config.id,ok:true,...report},null,2));
mkdirSync(resolve(root,"ddm-output"),{recursive:true});writeFileSync(resolve(root,"ddm-output/opt02.json"),JSON.stringify(report,null,2)+"\n");
}finally{await new Promise(r=>server.close(r))}
