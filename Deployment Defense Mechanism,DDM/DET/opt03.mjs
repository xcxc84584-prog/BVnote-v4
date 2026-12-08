import assert from "node:assert/strict";
import {readFileSync,mkdirSync,writeFileSync,existsSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createServer} from "node:http";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {chromium} from "playwright";
import {input} from "../Fixtures/opt03.mjs";
const root=fileURLToPath(new URL("../../",import.meta.url));
const config=JSON.parse(readFileSync(new URL("../opt03.json",import.meta.url)));
const baseline=resolve(process.argv[2]);
assert.equal(execFileSync("git",["rev-parse","HEAD"],{cwd:baseline,encoding:"utf8"}).trim(),config.baseline);
const roots={old:baseline,next:root};
const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="./style.css"><style>*{animation:none!important;transition:none!important;caret-color:transparent!important}</style></head><body></body></html>';
const server=createServer((req,res)=>{try{const u=new URL(req.url,"http://localhost"),parts=decodeURIComponent(u.pathname).split("/"),dir=roots[parts[1]];if(!dir)throw Error("scope");const rel=parts.slice(2).join("/");if(rel==="fixture"){res.setHeader("Content-Type","text/html");res.end(html);return}const p=resolve(dir,rel);if(!p.startsWith(dir.endsWith(sep)?dir:dir+sep))throw Error("scope");res.setHeader("Content-Type",extname(p)===".css"?"text/css":"text/javascript");res.end(readFileSync(p))}catch{res.statusCode=404;res.end()}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const base="http://127.0.0.1:"+server.address().port,hash=s=>createHash("sha256").update(s).digest("hex");
let browser;
try{
 browser=await chromium.launch({headless:true});
 async function exercise(side,locale,viewport){
  const page=await browser.newPage({viewport,reducedMotion:"reduce"});const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>route.request().url().startsWith(base+"/")?route.continue():route.abort());
  try{
   await page.goto(base+"/"+side+"/fixture");
   const result=await page.evaluate(async({input,locale})=>{
    document.documentElement.lang=locale;
    const [p,q,m,t,c,k,paint]=await Promise.all(["pdf-viewer.js","ppt-viewer.js","markdown-viewer.js","text-viewer.js","document-color.js","linkcore.js","palette.js"].map(s=>import("./"+s)));
    paint.applyPalette(locale==="en"?[245,245,245]:[24,24,24]);
    const rows=input.names.map(name=>({name,kind:"file"})),md=m.indexMarkdown(input.markdown);
    const pure={fileTypes:rows.map(r=>[p.isPdf(r),q.isPptx(r),m.isMarkdown(r),m.canReadText(r)]),pages:input.pages.map(n=>[p.pageNumber(n,10000),q.slideNumber(n,10000)]),colors:input.colors.map(s=>p.paletteRGB(s,[1,2,3])),matrix:p.paletteMatrix([24,24,24],[255,255,255]),markdown:md,search:m.findMarkdown(md.blocks,"Heading"),raster:p.rasterSize(10000,8000,3)};
    const log=[],record=(kind,event,extra={})=>{const fields={...extra};for(const key of ["durationMs","ms","chainId","fps","frameMs","canvasBytes","KBps"])delete fields[key];log.push([kind,event,fields])};
    const translate=key=>key;
    const viewers=[p.createPdfViewer({t:translate,record}),q.createPptViewer({config:k.CORE.ppt,record,createDocumentColorSwitch:c.createDocumentColorSwitch,paletteMatrix:p.paletteMatrix,paletteRGB:p.paletteRGB}),m.createMarkdownViewer({t:translate,record}),t.createTextViewer({t:translate,record})];
    const dialogs=[...document.querySelectorAll("dialog")].filter(e=>e.matches(".pdfViewer,.mdViewer"));
    const shell=e=>({tag:e.tagName,cls:e.className?.baseVal??e.className,text:e.childElementCount?null:e.textContent,attrs:[...e.attributes].filter(a=>a.name!=="style").map(a=>[a.name,a.value]).sort(),children:[...e.children].map(shell)});
    const initial=dialogs.map(shell);
    const failed=[];
    for(let i=0;i<3;i++){
     await viewers[i].open({name:["a.pdf","a.pptx","a.md"][i],key:"test"+i,getFile:async()=>{throw Error("fixture_failure")}});
     const d=dialogs[i];failed.push({opened:viewers[i].opened,status:d.querySelector("[role=status]").textContent,tree:shell(d)});
     viewers[i].close();
    }
    const text=viewers[3];await text.open({name:"a.txt",key:"test3",getFile:async()=>new File([input.text],"a.txt")});
    window.ddm={text,dialogs,log,shell,initial,pure,failed};
    return {pure,initial,failed}
   },{input,locale});
   await page.waitForFunction(()=>document.querySelector(".textViewer .textRows")?.children.length>0);
   const active=await page.evaluate(()=>{
    const {dialogs,shell}=window.ddm,d=dialogs[3],r=d.getBoundingClientRect(),input=d.querySelector(".docColorSwitch input");
    input.click();
    const before=Array.from(d.querySelectorAll("button,input,output"),e=>[e.className,e.getAttribute("aria-label"),e.disabled,e.textContent,getComputedStyle(e).display]);
    return {opened:d.open,rect:[r.x,r.y,r.width,r.height],controls:before,autoColor:d.dataset.autoColor,position:d.querySelector(".mdLineForm input").value}
   });
   await page.evaluate(async()=>{document.activeElement?.blur();await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
   // Compare rendered text, geometry and computed styles in the scroll region separately
   // from the screenshot of the fixed toolbar. Native scrollbar fade / raster timing is
   // not an application output. Keep exact pixel comparison of the fixed UI.
   const rendered=await page.evaluate(()=>{const d=document.querySelector(".textViewer");return [...d.querySelectorAll(".textRows *")].map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return [e.className,e.textContent,r.x,r.y,r.width,r.height,s.color,s.backgroundColor,s.fontFamily,s.fontSize,s.fontWeight]})});
   let shot=null,stable=0;for(let attempt=0;attempt<12;attempt++){const next=hash(await page.locator(".textViewer .mdHead").screenshot({animations:"disabled"}));stable=next===shot?stable+1:0;shot=next;if(stable>=2)break;await page.waitForTimeout(100)}assert.ok(stable>=2,"toolbar screenshot did not stabilize");
   const end=await page.evaluate(async()=>{
    const {text,log,dialogs}=window.ddm;text.close();
    let resolve;const pending=text.open({name:"late.txt",key:"late",getFile:()=>new Promise(r=>resolve=r)});text.close();resolve(new File(["late"],"late.txt"));await pending;
    const storage=Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)]);
    return {opened:text.opened,dialogs:dialogs.map(d=>d.open),storage,events:log.filter(x=>!/(frame|render|paint|resize|outline)/.test(x[1]))}
   });
   assert.deepEqual(errors,[]);
   return {...result,active,rendered,shot,end}
  }finally{await page.close()}
 }
 const cases=[];
 for(const locale of config.locales)for(const viewport of config.viewports){
  const old=await exercise("old",locale,viewport),next=await exercise("next",locale,viewport);
  assert.deepEqual(next,old,locale+" "+viewport.width+" viewer contract differs");
  const mutated=structuredClone(old);mutated.active.autoColor="invalid";
  assert.notEqual(hash(JSON.stringify(old)),hash(JSON.stringify(mutated)));
  cases.push({locale,viewport,hash:hash(JSON.stringify(old))});
 }
 const sizes=Object.fromEntries(config.targets.map(p=>[p,{before:existsSync(resolve(baseline,p))?readFileSync(resolve(baseline,p)).length:0,after:existsSync(resolve(root,p))?readFileSync(resolve(root,p)).length:0}]));
 const report={event:"ddm.det",chainId:config.id,baseline:config.baseline,ok:true,cases,sizes};
 console.log(JSON.stringify(report,null,2));mkdirSync(resolve(root,"ddm-output"),{recursive:true});writeFileSync(resolve(root,"ddm-output/opt03.json"),JSON.stringify(report,null,2));
}finally{await browser?.close();await new Promise(r=>server.close(r))}
