import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,extname,sep} from "node:path";
import {chromium} from "playwright";
const root=fileURLToPath(new URL("../",import.meta.url));
const server=createServer(async(req,res)=>{try{
 const path=resolve(root,"."+decodeURIComponent(new URL(req.url,"http://localhost").pathname));
 if(!path.startsWith(root.endsWith(sep)?root:root+sep))throw Error("invalid");
 let data=await readFile(path);
 const type=extname(path);
 if(type===".html")data=String(data).replace(/<link[^>]+https:\/\/[^>]+>/g,"").replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,"");
 res.writeHead(200,{"Content-Type":{".html":"text/html",".css":"text/css",".svg":"image/svg+xml",".js":"text/javascript"}[type]||"application/octet-stream"});res.end(data);
 }catch{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 for(const [path,count] of [["index.html",3],["database/index.html",2],["privacy.html",1],["terms.html",1]]){
  await page.goto("http://127.0.0.1:"+server.address().port+"/"+path);
  const result=await page.evaluate(async()=>{
   const {applyPalette}=await import("/palette.js");
   const {createBrandLogo,setBrandProgress}=await import("/brand-logo.js");
   applyPalette([240,200,160]);
   const marks=[...document.querySelectorAll(".portal-mark")];
   const colors=marks.map(mark=>getComputedStyle(mark.querySelector(".portal-bg")).fill);
   const cores=marks.map(mark=>getComputedStyle(mark.querySelector(".portal-core")).animationName);
   const loader=createBrandLogo("brand-logo","loading");document.body.append(loader);
   setBrandProgress(loader,50);
   const pending=loader.querySelectorAll("[data-pending]").length;
   const energy=getComputedStyle(loader.querySelector(".portal-energy")).animationName;
   setBrandProgress(loader,100);
   return {colors,cores,pending,energy,complete:loader.dataset.portalMode,ids:[...document.querySelectorAll(".portal-mark defs [id]")].map(n=>n.id),favicon:document.querySelector("link[rel=icon]").href};
  });
  assert.equal(result.colors.length,count);assert(result.colors.every(c=>c==="rgb(240, 200, 160)"),path);
  assert(result.cores.every(c=>c==="portal-breathe"),path);assert.equal(result.pending,3);assert.equal(result.energy,"portal-flow");assert.equal(result.complete,"idle");
  assert.equal(new Set(result.ids).size,result.ids.length);
  assert(decodeURIComponent(result.favicon).includes("--bg:rgb(240,200,160)"));
 }
 await page.emulateMedia({reducedMotion:"reduce"});
 assert.equal(await page.locator(".portal-core").first().evaluate(n=>getComputedStyle(n).animationName),"none");
 console.log("Portal V2 browser smoke passed");
}finally{await browser.close();await new Promise(r=>server.close(r))}
