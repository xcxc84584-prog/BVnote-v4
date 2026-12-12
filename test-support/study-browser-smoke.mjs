import {chromium} from "playwright";
import {readFile} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
import assert from "node:assert/strict";
const root=resolve(".");
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
let page=await browser.newPage({viewport:{width:360,height:740},hasTouch:true});
const errors=[];
page.on("pageerror",e=>{console.error(e);errors.push(e.message)});
page.setDefaultTimeout(4500);
const fixture=`
window.startStudyTest=async developer=>{
 user={sub:"fixture"};
 accountSnapshot={sub:user.sub,member:false,developer};
 checkAccount=async()=>accountSnapshot;
 const suffix="?v="+CORE.version.replaceAll(".","");
 const {registerStorageRoot,storageDescriptor}=await import("./storage-provider.js"+suffix);
 const {bindRoot}=await import("./storage.js"+suffix);
 const {createRepository,listRepositories}=await import("./repositories.js"+suffix);
 const {studyRoot}=await import("./study-store.js"+suffix);
 root=await navigator.storage.getDirectory();
 await bindRoot(root,user.sub,true,{persist:false});
 registerStorageRoot(root,storageDescriptor({provider:"local",owner:user.sub,rootId:"fixture"}));
 await createRepository(root,user.sub,{name:"General"});
 if(developer){
  const study=await studyRoot(root,user.sub);
  await createRepository(study,user.sub,{name:"Calculus"});
 }
 page("home");await repoUI.load(root,user.sub);
 window.fixture={root,version:CORE.version,repoUI,agentStorage,record,t};
};
`;
async function serve(){await page.route("**/*",async route=>{
 const url=new URL(route.request().url());
 if(url.hostname!=="localhost")return route.abort();
 const file=resolve(root,"."+(url.pathname==="/"?"/index.html":url.pathname));
 if(!file.startsWith(root+sep))return route.abort();
 try{
  const data=await readFile(file);
  const type={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml"}[extname(file)];
  await route.fulfill({contentType:type,body:file===resolve(root,"app.js")?data.toString()+"\n"+fixture:file===resolve(root,"agent-storage-ui.js")?data.toString().replace("control:pathControl","control:window.testControl||pathControl"):data});
 }catch{await route.fulfill({status:404})}
});}
async function start(developer){
 await page.goto("http://localhost/");
 await page.waitForFunction(()=>window.startStudyTest!==undefined);
 await page.evaluate(d=>window.startStudyTest(d),developer);
 await page.getByText("General",{exact:true}).first().waitFor();
 await page.evaluate(()=>fixture.agentStorage.button.click());
 assert.equal(await page.locator('[data-feature="study"]').isVisible(),developer);
}
try{
 await serve();
 await start(true);
 await page.locator('[data-feature="study"]').click();
 const row=page.getByText("Calculus",{exact:true}).first();
 await row.click();
 await page.waitForSelector("#studyMap");
 for(const width of [320,360,390,430,844,1280]){
  await page.setViewportSize({width,height:width===844?390:740});
  await page.waitForTimeout(60);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.click("#studyMenu");
  assert.ok(await page.evaluate(()=>document.querySelector(".studyPopup").getBoundingClientRect().right<=innerWidth));
  await page.click("#studyMenu");
 }
 await page.setViewportSize({width:390,height:844});
 await page.click("#studyEdit");
 await page.evaluate(()=>{
  document.querySelector("[data-root][data-node]").click();
  const choices=[...document.querySelectorAll(".studyPopup button")];
  if(!choices.length||choices.some(b=>!b.disabled))throw Error("node actions enabled immediately");
  window.openedAt=performance.now();
 });
 await page.waitForSelector(".studyPopup button:enabled");
 assert.ok(await page.evaluate(()=>performance.now()-openedAt>=195));
 page.once("dialog",d=>d.accept("Limits"));
 await page.click(".studyPopup button");
 await page.waitForSelector(".studyBoard button:nth-of-type(2)");
 await page.click("#studyEdit");
 await page.getByText("Limits",{exact:true}).first().click();
 await page.waitForSelector("#studyBack");
 await page.waitForSelector("#workspace textarea");
 assert.equal(await page.locator("#studyBack svg circle").count(),3);
 await page.click("#repoBrandHome");
 await page.waitForSelector("#studyMap");
 assert.equal(await page.locator(".studyBoard button").count(),2);
 const times=[],returns=[];
 await page.evaluate(()=>{
  window.timings={chat:[],map:[]};
  document.addEventListener("pointerdown",event=>{
   const chat=event.target.closest(".studyBoard button");
   if(!chat&&!event.target.closest("#studyBack"))return;
   const start=performance.now();
   function ready(){
    const el=document.querySelector(chat?".wsComposer textarea:enabled":"#studyMap");
    if(!el?.getClientRects().length)return requestAnimationFrame(ready);
    timings[chat?"chat":"map"].push(performance.now()-start);
   }
   requestAnimationFrame(ready);
  },true);
 });
 for(let i=0;i<30;i++){
  const start=performance.now();
  await page.locator(".studyBoard button").filter({hasText:"Limits"}).click();
  await page.waitForSelector(".wsComposer textarea:enabled");
  times.push(performance.now()-start);
  const backStart=performance.now();
  await page.click("#studyBack");
  await page.waitForSelector("#studyMap");
  returns.push(performance.now()-backStart);
  assert.equal(await page.locator("#studyMap").count(),1);
 }
 await page.waitForFunction(()=>timings.map.length===30&&timings.chat.length===30);
 returns.sort((a,b)=>a-b);
 console.log("return 30 P50/P95 ms",returns[14],returns[28]);
 console.log("first frame",await page.evaluate(()=>Object.values(timings).map(ts=>{ts.sort((a,b)=>a-b);return [ts.length,ts[14],ts[28]]})));
 times.sort((a,b)=>a-b);
 console.log("chat 30 P50/P95 ms",times[14],times[28]);

 await page.click("#repoBrandHome");
 await row.waitFor();
 await page.click("#repoAgent");
 await page.waitForSelector('[data-feature="studyHome"]');
 await page.click("#repoAgent");
 await page.click("#repoBrandHome");
 await page.getByText("General",{exact:true}).first().waitFor();
 await page.click("#repoAgent");
 await page.click('[data-feature="study"]');
 await row.click();
 await page.waitForSelector("#studyMap");
 await page.click("#repoAgent");
 await page.click('[data-feature="studyHome"]');
 await page.getByText("General",{exact:true}).first().waitFor();
 const report=await page.evaluate(async()=>{
  const suffix="?v="+fixture.version.replaceAll(".","");
  const {mountMap}=await import("./study-map.js"+suffix);
  const {reconcile}=await import("./study-model.js"+suffix);
  const reports=[];
  for(const count of [100,1000]){
   const rows=new Map(Array.from({length:count},(_,i)=>[String(i),{id:String(i),name:"Node "+i}]));
   const graph=reconcile([...rows.values()],{});
   graph.nodes.forEach((n,i)=>{n.x=(i%32)*158;n.y=Math.floor(i/32)*100});
   const map=mountMap({store:{key:"bench"+count,graph,rows},t:fixture.t,record:(kind,event,data)=>{if(event==="learning.map.gesture.end")reports.push(data)},menu:document.querySelector("#studyMenu"),edit:document.querySelector("#studyEdit"),active:()=>true});
   const board=document.querySelector(".studyBoard");
   const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve));
   await tick();await tick();
   for(let j=0;j<90;j++){
    board.dispatchEvent(new WheelEvent("wheel",{deltaY:j<45?-12:12,clientX:195,clientY:420}));
    await tick();
   }
   await new Promise(r=>setTimeout(r,240));
   map.destroy();
  }
  return reports;
 });
 assert.ok(report.length>=2&&report.every(r=>r.fps>0));
 console.log("MAP",report);
 await page.close();
 page=await browser.newPage({viewport:{width:360,height:740}});
 page.setDefaultTimeout(4500);
 page.on("pageerror",e=>errors.push(e.message));
 await serve();
 await start(false);
 await page.evaluate(async()=>{
  await fixture.repoUI.enterStudy();
  if(fixture.repoUI.study)throw Error("unexpected access");
  document.querySelector("dialog[open]")?.close();
  fixture.agentStorage.closeMenu();
  const {createPathControlClient}=await import("./path-control-client.js?v="+fixture.version.replaceAll(".",""));
  const localRoot=fixture.root;
  window.testControl=createPathControlClient({
   context:()=>({user:{sub:"fixture"},scope:{id:"root"},localRoot}),
   loginCredential:async()=>({token:"fixture"}),
   fetcher:async(url,{body})=>{
    if(!url.startsWith("http://127.0.0.1:"))return Response.json({revision:1,policy:{enabled:false,rules:[]}});
    if(url.endsWith("/sync")){
     const {mainRepository}=JSON.parse(body);
     if(mainRepository&&!window.retry)return Response.json({revision:1,mainRepository:"wrong"});
     if(mainRepository)window.bound=mainRepository;
     return Response.json({revision:1,mainRepository});
    }
    return Response.json({requests:[]});
   }
  });
  await testControl.connect({port:18765,token:"0".repeat(64)});
 });
 await page.getByText("General",{exact:true}).first().click();
 await page.waitForSelector(".wsComposer textarea:enabled");
 await page.evaluate(()=>fixture.agentStorage.aiConfig.open());
 await page.click(".pluginMcpChoice:not(#aiAgentProfile)");
 await page.click(".studyPair button:first-child");
 await page.click(".pluginMcpChoice:not(#aiAgentProfile)");
 await page.click(".studyPair button:last-child");
 await page.waitForSelector(".studyPair button:last-child");
 assert.equal(await page.evaluate(()=>window.bound),undefined);
 await page.evaluate(()=>window.retry=true);
 await page.click(".studyPair button:last-child");
 await page.click(".studyPair button:last-child");
 await page.waitForSelector(".pluginRepoConfiguration");
 assert.ok(await page.evaluate(()=>!!window.bound));
 await page.evaluate(()=>document.querySelector("#aiAgentConfigDialog").close());
 await page.waitForTimeout(60);
 await page.evaluate(()=>fixture.agentStorage.aiConfig.open());
 await page.click(".pluginMcpChoice:not(#aiAgentProfile)");
 await page.waitForSelector(".pluginRepoConfiguration");
 assert.equal(await page.locator(".studyPair").isVisible(),false);
 assert.deepEqual(errors,[]);
 console.log("Study workflow passed");
} catch(e){console.error(await page.evaluate(()=>({body:document.body.innerText.slice(0,420),page:document.body.dataset.page,study:document.body.dataset.study})));throw e}
finally{await browser.close()}
