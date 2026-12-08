import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,extname,sep} from "node:path";
import {chromium} from "playwright";
const root=fileURLToPath(new URL("../",import.meta.url));
const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><style>:root{--bg:#eee;--surface:#fff;--border:#777;--text:#222;--muted:#666;--hover:#ddd}</style></head><body data-page="home"><main><section id="home"><div id="repoToolbar"><div id="repoSearchBox"><input id="repoSearch"></div></div><div id="repoList"></div></section></main></body></html>';
const server=createServer(async(req,res)=>{try{const pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);if(pathname==="/fixture"){res.writeHead(200,{"Content-Type":"text/html"});res.end(html);return}const file=resolve(root,"."+pathname);if(!file.startsWith(root.endsWith(sep)?root:root+sep))throw Error("invalid");const data=await readFile(file);res.writeHead(200,{"Content-Type":extname(file)===".css"?"text/css":"text/javascript"});res.end(data)}catch{res.writeHead(404);res.end()}});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));let browser;
try{browser=await chromium.launch({headless:true});for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
 const page=await browser.newPage({viewport}),errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("http://127.0.0.1:"+server.address().port+"/fixture");
 await page.evaluate(async()=>{
  const {initTableDirectory}=await import("/table-directory-ui.js"),{startDirectoryBuild,writeDirectoryBranch,finishDirectoryBuild}=await import("/table-directory-index.js");
  const owner="browser-fixture",name="A very long repository name for horizontal breadcrumb overflow",path=Array.from({length:6},(_,i)=>({id:"r"+i,name:name+i}));
  window.table=initTableDirectory({t:k=>k==="tableBuildProgress"?"{done}/{total} · {nodes} · {files}":k,record:()=>{},ensure:async(_force,report)=>{report({stage:"scan",done:2,discovered:10,nodes:9,manifests:8});await new Promise(resolve=>{window.releaseBuild=resolve});await startDirectoryBuild(owner);await writeDirectoryBranch(owner,path.map(x=>x.id).join("/"),[{id:"leaf",name:"Lesson 4",icon:"folder",description:""}]);await finishDirectoryBuild(owner);report({stage:"done",done:10,discovered:10,nodes:9,manifests:10});return true},open:()=>{},canNavigate:()=>true,canManage:()=>true,edit:()=>{},remove:()=>{},move:()=>{}});
  window.table.show();window.build=window.table.bind(owner,path);
 });
 await page.locator(".repoTableLoading").waitFor();await page.waitForFunction(()=>document.querySelector(".repoTableLoading p")?.textContent==="2/10 · 9 · 8");
 const geometry=await page.locator(".repoTableBreadcrumb").evaluate(e=>{const rect=e.getBoundingClientRect(),host=e.parentElement.getBoundingClientRect(),style=getComputedStyle(e);return {height:rect.height,flow:style.flexDirection,wrap:style.flexWrap,overflow:e.scrollWidth>e.clientWidth,ys:[...e.children].map(x=>x.getBoundingClientRect().top+x.getBoundingClientRect().height/2),left:host.left,right:innerWidth-host.right}});
 assert.equal(geometry.flow,"row");assert.equal(geometry.wrap,"nowrap");assert.ok(geometry.height<=33);assert.ok(Math.max(...geometry.ys)-Math.min(...geometry.ys)<2);assert.ok(geometry.left>=11&&geometry.right>=11);if(viewport.width===390)assert.ok(geometry.overflow);
 await page.evaluate(()=>window.releaseBuild());await page.locator(".repoTableLoading").waitFor({state:"hidden"});await page.getByText("Lesson 4",{exact:true}).waitFor();if(viewport.width>=768){const rect=await page.evaluate(()=>{const a=document.querySelector(".repoTableDirectory").getBoundingClientRect(),b=document.querySelector("#repoSearchBox").getBoundingClientRect();return [Math.abs(a.left-b.left),Math.abs(a.right-b.right)]});assert.ok(rect.every(n=>n<2))}
 await page.evaluate(()=>{window.releaseBuild=null;window.rebuild=window.table.refresh(true)});await page.waitForFunction(()=>typeof window.releaseBuild==="function");assert.ok(await page.getByText("Lesson 4",{exact:true}).isVisible());await page.evaluate(()=>window.releaseBuild());await page.evaluate(()=>window.rebuild);await page.locator(".repoTableLoading").waitFor({state:"hidden"});await page.getByText("Lesson 4",{exact:true}).waitFor();
 await page.evaluate(()=>{window.table.hide();window.table.show();for(let i=0;i<20;i++)window.dispatchEvent(new Event("resize"))});await page.getByText("Lesson 4",{exact:true}).waitFor();assert.deepEqual(errors,[]);await page.close();console.log("table directory browser smoke passed",viewport);
 }}finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
