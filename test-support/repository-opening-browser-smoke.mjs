import assert from "node:assert/strict";
import {chromium} from "playwright";
import {readFile} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
const root=resolve(".");
const browser=await chromium.launch({headless:true});
const fixture=`
window.setupOpeningTest=async()=>{
 user={sub:"opening-fixture"};accountSnapshot={sub:user.sub,member:false,developer:true};
 checkAccount=async()=>accountSnapshot;
 const suffix="?v="+CORE.version.replaceAll(".","");
 const {registerStorageRoot,storageDescriptor}=await import("./storage-provider.js"+suffix);
 const {bindRoot}=await import("./storage.js"+suffix);
 const {createRepository,childRepositoryScope}=await import("./repositories.js"+suffix);
 root=await navigator.storage.getDirectory();await bindRoot(root,user.sub,true,{persist:false});
 registerStorageRoot(root,storageDescriptor({provider:"local",owner:user.sub,rootId:"opening-fixture"}));
 const chat=await createRepository(root,user.sub,{name:"Opening Chat"});
 const child=await childRepositoryScope(root,user.sub,chat.id);
 const nested=await createRepository(child,user.sub,{name:"Nested Chat"});
 await createRepository(root,user.sub,{name:"Opening Map",repositoryType:"Map"});
 page("home");await repoUI.load(root,user.sub);
 window.openingFixture={repoUI,chatId:chat.id,nestedId:nested.id,delayAuthorization(){checkAccount=()=>new Promise(resolve=>{window.releaseAuthorization=()=>{checkAccount=async()=>accountSnapshot;resolve(accountSnapshot)}})}};
};
`;
try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true}),errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",async route=>{
  const url=new URL(route.request().url());if(url.hostname!=="localhost")return route.abort();
  const path=resolve(root,"."+(url.pathname==="/"?"/index.html":url.pathname));
  if(!path.startsWith(root+sep))return route.abort();
  try{
   const data=await readFile(path);
   await route.fulfill({contentType:{".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml"}[extname(path)],body:path===resolve(root,"app.js")?data.toString()+"\n"+fixture:data});
  }catch{await route.fulfill({status:404})}
 });
 await page.goto("http://localhost/");await page.waitForFunction(()=>!!window.setupOpeningTest);await page.evaluate(()=>setupOpeningTest());
 const name=n=>page.getByRole("button",{name:n,exact:true});
 await name("Opening Map").waitFor();
 async function startMonitor(){
  await page.evaluate(()=>{
   const seen=new Set(),trace={frames:0,uncovered:0,loaders:0,stop:false};window.openTrace=trace;
   const tick=()=>{
    if(trace.stop)return;
    const dialogs=[...document.querySelectorAll(".cnLoadingScreen[open]")];
    for(const d of dialogs)seen.add(d);
    trace.loaders=seen.size;
    if(seen.size){
     trace.frames++;
     const home=document.getElementById("repoTableDirectory");
     if(!dialogs.length&&home&&!home.hidden&&getComputedStyle(home).visibility==="visible"&&document.body.dataset.page==="home"&&!document.getElementById("studyMap"))trace.uncovered++;
    }
    requestAnimationFrame(tick);
   };requestAnimationFrame(tick);
  });
 }
 async function finishMonitor(){return page.evaluate(()=>{openTrace.stop=true;return openTrace})}
 // Hold actual authorization after the table's physical verification.
 await page.evaluate(()=>openingFixture.delayAuthorization());await startMonitor();
 await name("Opening Map").click();await page.waitForFunction(()=>typeof window.releaseAuthorization==="function");
 await page.evaluate(()=>new Promise(resolve=>{let n=0;const frame=()=>++n===6?resolve():requestAnimationFrame(frame);requestAnimationFrame(frame)}));
 const during=await page.evaluate(()=>({visible:!!document.querySelector(".cnLoadingScreen[open]"),trace:openTrace}));
 assert.ok(during.visible&&during.trace.uncovered===0,"Map exposed directory during authorization: "+JSON.stringify(during));
 await page.evaluate(()=>releaseAuthorization());await page.locator("#studyMap:not([data-verifying])").waitFor();await page.locator(".cnLoadingScreen[open]").waitFor({state:"hidden"});
 const mapTrace=await finishMonitor();assert.equal(mapTrace.uncovered,0);assert.equal(mapTrace.loaders,1);
 await page.locator("#repoBrandHome").click();await name("Opening Chat").waitFor();
 // Delay the physical directory lookup so the preflight loader is painted.
 await page.evaluate(()=>{
  const original=FileSystemDirectoryHandle.prototype.getDirectoryHandle;
  window.holdRepo=openingFixture.chatId;
  FileSystemDirectoryHandle.prototype.getDirectoryHandle=async function(name,opts){
   if(name===window.holdRepo){window.holdRepo=null;await new Promise(resolve=>window.releaseVerification=resolve)}
   return original.call(this,name,opts);
  };
 });
 await startMonitor();await name("Opening Chat").click();await page.waitForFunction(()=>typeof window.releaseVerification==="function");
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await page.locator(".cnLoadingScreen[open]").count(),1);
 await page.evaluate(()=>releaseVerification());await page.locator('body[data-page="workspace"]').waitFor();await page.waitForFunction(()=>!document.querySelector(".cnLoadingScreen[open]")&&!document.getElementById("workspace").inert);
 const chatTrace=await finishMonitor();assert.equal(chatTrace.uncovered,0);assert.equal(chatTrace.loaders,1);
 await page.locator("#repoBrandHome").click();await name("Opening Chat").waitFor();
 await page.locator("#repoTableDirectory .repoTableRow").filter({hasText:"Opening Chat"}).locator(".repoTableExpand").click();await name("Nested Chat").waitFor();
 await page.evaluate(()=>{window.releaseVerification=null;window.holdRepo=openingFixture.nestedId});
 await startMonitor();await name("Nested Chat").click();await page.waitForFunction(()=>typeof window.releaseVerification==="function");
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await page.evaluate(()=>releaseVerification());await page.locator('body[data-page="workspace"]').waitFor();await page.waitForFunction(()=>!document.querySelector(".cnLoadingScreen[open]")&&!document.getElementById("workspace").inert);
 const nestedTrace=await finishMonitor();assert.equal(nestedTrace.uncovered,0);assert.equal(nestedTrace.loaders,1);
 assert.deepEqual(errors,[]);console.log("repository opening mobile smoke passed",JSON.stringify({mapTrace,chatTrace,nestedTrace}));
}finally{await browser.close()}
