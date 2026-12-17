import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,extname,sep} from "node:path";
import {chromium} from "playwright";
const root=fileURLToPath(new URL("../",import.meta.url));
const types={".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".html":"text/html"};
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body data-page="home"><header><button class="brand" id="repoBrandHome"><svg class="brand-logo" viewBox="0 0 100 100"><rect x="3" y="3" width="94" height="94" rx="22"/><path d="M50 20 80 50 50 80 20 50Z"/></svg><span data-brand>Cluster Note</span></button><div class="headerActions"><button id="settings">Settings</button></div></header><main><section id="home">Home<button id="fixtureRepository">Repository</button></section><section id="workspace" hidden>Chat<textarea id="fixtureChat"></textarea></section></main></body></html>';
const server=createServer(async(req,res)=>{try{const pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);if(pathname==="/fixture"){res.writeHead(200,{"Content-Type":"text/html"});res.end(html);return}const file=resolve(root,"."+pathname);if(!file.startsWith(root.endsWith(sep)?root:root+sep))throw Error("invalid");const data=await readFile(file);res.writeHead(200,{"Content-Type":types[extname(file)]||"application/octet-stream"});res.end(data)}catch{res.writeHead(404);res.end()}});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try{
 browser=await chromium.launch({headless:true});
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
 const page=await browser.newPage({viewport});const errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("dialog",async d=>{errors.push("unexpected browser dialog: "+d.type());await d.dismiss()});
 await page.goto("http://127.0.0.1:"+server.address().port+"/fixture");
 const hashCheck=await page.evaluate(async()=>{const {createHashWorkers,hashBlob}=await import("/backup-hash.js"),{B}=await import("/backup-contract.js");let completed=0;const Native=window.Worker;window.Worker=class extends Native{constructor(...args){super(...args);this.addEventListener("message",e=>{if(e.data?.type==="result")completed++})}};const blob=new Blob([new Uint8Array(B.hashWorkerMinBytes+17).fill(9)]),pool=createHashWorkers();try{const progress=[];const actual=await pool.hash(blob,undefined,n=>progress.push(n));return {equal:JSON.stringify(actual)===JSON.stringify(await hashBlob(blob)),last:progress.at(-1),size:blob.size,completed}}finally{pool.close();window.Worker=Native}});assert.ok(hashCheck.equal&&hashCheck.last===hashCheck.size&&hashCheck.completed===1);
 const controls=await page.evaluate(async()=>{const {CORE}=await import("/linkcore.js"),p=document.createElement("div");p.className="wsAgentProgress";for(const [k,v] of Object.entries(CORE.agentAPI.responseControls))p.style.setProperty("--agent-response-"+k,v+"px");p.innerHTML='<span>Agent response interrupted</span><div class="wsAgentControls"><button class="wsAgentContinue">Continue</button><button class="wsAgentStop">Stop</button></div>';document.querySelector("main").append(p);const [a,b]=p.querySelectorAll("button"),rect=[a,b].map(e=>({h:e.getBoundingClientRect().height,y:e.getBoundingClientRect().top,font:parseFloat(getComputedStyle(e).fontSize)}));a.hidden=true;const hidden=getComputedStyle(a).display==="none";p.remove();return {rect,hidden}});assert.ok(controls.hidden&&controls.rect.every(r=>r.h<=30&&r.font===12)&&Math.abs(controls.rect[0].y-controls.rect[1].y)<1,JSON.stringify(controls));
 // Exercise the shared document toolbar at narrow and wide screen sizes in all supported languages.
 for(const width of (viewport.width<760?[320,390]:[viewport.width])){
  await page.setViewportSize({width,height:viewport.height});
  const results=await page.evaluate(async()=>{
   const {textShell,textControls,mountTextShell,labelTextControls,setTextLineTotal}=await import("/document-viewer-core.js");
   const {createDocumentColorSwitch}=await import("/document-color.js");
   const {words}=await import("/agent-workspace/i18n.js");
   const translations=[["zh-TW","前往","編輯","儲存","共 122 行","編程工作區"],["en","Go","Edit","Save","122 lines","Programming Workspace"],["fr","Aller","Modifier","Enregistrer","122 lignes","Espace de programmation"],["ja","移動","編集","保存","全 122 行","プログラミングワークスペース"],["es","Ir","Editar","Guardar","122 líneas","Espacio de programación"],["hi","जाएँ","संपादित करें","सहेजें","कुल 122 पंक्तियाँ","प्रोग्रामिंग कार्यस्थल"]];
   const previous=document.documentElement.lang,results=[];
   try{for(const md of [false,true])for(const [locale,go,edit,save,total,title] of translations){
    document.documentElement.lang=locale;let jumps=0,edits=0;const ui=textControls(textShell(md),{back:()=>{},toggle:()=>{},hideSearch:()=>{},step:()=>{},jump:()=>jumps++,editor:()=>({active:false}),edit:()=>edits++,t:()=>edit,md});
    const color=createDocumentColorSwitch({dialog:ui.dialog,format:md?"md":"text",record:()=>{}});const labelList=["Outline","Search","Line",go];labelTextControls(ui,i=>labelList[i]||"Line","Close",2,2,2);const wrap=document.createElement("div");wrap.className="mdFootWrap";mountTextShell(ui,color,md?{wrap}:{});
    ui.dialog.showModal();ui.position.value="89";setTextLineTotal(ui.total,total);ui.editButton.hidden=false;
    const inspect=()=>{const controls=[ui.position,ui.go,ui.editButton,color.element],r=controls.map(e=>e.getBoundingClientRect()),foot=ui.foot.getBoundingClientRect();return {heights:r.map(x=>x.height),widths:r.slice(0,3).map(x=>x.width),aligned:r.every(x=>Math.abs(x.top-r[0].top)<1),inside:r.every(x=>x.left>=foot.left-1&&x.right<=foot.right+1),countInside:ui.total.getBoundingClientRect().width>0,nowrap:getComputedStyle(ui.foot).flexWrap==="nowrap"}};
    const view=inspect();ui.editButton.textContent=save;const editing=inspect();ui.form.requestSubmit();ui.editButton.click();const input=color.element.querySelector("input");const before=input.checked;input.click();const toggled=before!==input.checked;const fullLabel=ui.total.title===total&&!!input.getAttribute("aria-label");ui.editButton.hidden=true;const readOnly=ui.editButton.getBoundingClientRect().width===0;ui.dialog.close();ui.dialog.remove();
    results.push({md,locale,view,editing,jumps,edits,toggled,fullLabel,readOnly,renamed:words(locale).title===title});
   }}finally{document.documentElement.lang=previous}return results
  });
  for(const result of results){for(const phase of [result.view,result.editing]){assert.ok(phase.aligned&&phase.inside&&phase.countInside&&phase.nowrap,JSON.stringify({width,result}));assert.ok(phase.heights.every(n=>Math.abs(n-44)<1),JSON.stringify(result));assert.ok(phase.widths.every(n=>Math.abs(n-phase.widths[0])<1),JSON.stringify(result))}assert.ok(result.jumps===1&&result.edits===1&&result.toggled&&result.fullLabel&&result.readOnly&&result.renamed,JSON.stringify(result))}
 }
 await page.setViewportSize(viewport);
 await page.evaluate(async()=>{
  const {createWorkspace}=await import("/agent-workspace/index.js");const root="C:\\Project",file=root+"\\main.js",file2=root+"\\main.cpp";
  const items=[{kind:"directory",name:"src"},{kind:"file",name:"main.cpp"},{kind:"file",name:"main.js"}],data="const answer = 42;\n",events=[];
  window.workspaceEvents=events;window.capacity=4;window.capacityWrites=[];window.transferSettings={throughputMiB:32,limitMiB:1024};window.writes=[];window.watchRevision=0;window.watchEvents=[];window.watchLists=[];window.watchRequests=0;window.externalChange=(name,kind="rename")=>{window.watchEvents.push({revision:++window.watchRevision,kind,relative:name})};
  const glyph=()=>{const node=document.createElement("span");node.className="agentGlyph";node.innerHTML='<svg viewBox="0 0 24 24"><path d="M3 3h18v18H3z" fill="none" stroke="currentColor"/></svg>';return node};
  const request=async(method,args)=>{switch(method){
   case "local.status":return {deviceId:"fixture-device",authorized:true,terminalReady:false,workspaceCapabilities:["root.changes"],roots:[{rootId:"root1",revision:window.watchRevision,watching:true}]}; // old optional flag deliberately omitted
   case "transfer.settings.status":return {...window.transferSettings};
   case "transfer.settings.configure":Object.assign(window.transferSettings,args);return {...window.transferSettings};
   case "ps.scheduler.status":return {capacity:window.capacity,capacityLimit:16,active:0,queued:0,maxQueued:64};
   case "ps.scheduler.configure":window.capacity=args.capacity;window.capacityWrites.push(args.capacity);return {capacity:window.capacity,capacityLimit:16,active:0,queued:0,maxQueued:64};
   case "root.changes":{window.watchRequests++;await new Promise(resolve=>setTimeout(resolve,100));const cursor=args.cursors.find(x=>x.rootId==="root1")?.revision??0;return {deviceId:"fixture-device",authorized:true,terminalReady:false,roots:[{rootId:"root1",revision:window.watchRevision,watching:true,full:false,changes:window.watchEvents.filter(e=>e.revision>cursor)}]}}
   case "root.locations":if(window.failLocations)throw Error("invalid_operation");return {locations:[{path:root,kind:"directory"}]};
   case "root.browse":return {path:root,parent:"C:\\",items,next:null};
   case "root.open":return {rootId:"root1",absolutePath:root,deviceId:"fixture-device",revision:0,watching:true};
   case "root.close":return {ok:true};
   case "root.list":return {roots:[{rootId:"root1",absolutePath:root,deviceId:"fixture-device",revision:0,watching:true}]};
   case "file.create":case "folder.create":items.push({kind:method==="file.create"?"file":"directory",name:args.path.split("\\").at(-1)});return {ok:true};
   case "file.rename":{const item=items.find(i=>i.name===args.path.split("\\").at(-1));if(!item)throw Error("not_found");item.name=args.destination.split("\\").at(-1);return {ok:true}}
   case "file.list":{window.watchLists.push(args.path);return {items:args.path===root?items:args.path===root+"\\src"?[{kind:"directory",name:"deep"}]:args.path===root+"\\src\\deep"?[{kind:"file",name:"nested.js"},...(window.externalFile?[{kind:"file",name:window.externalFile}]:[])]:[],next:null}};
   case "file.stat":{const changed=args.path.endsWith("nested.js")&&window.externalText!==undefined;return {kind:"file",path:args.path,size:changed?window.externalText.length:data.length,version:changed?"external-version-"+(window.externalVersion||0):"fixture-version"}};
   case "file.read":{const changed=args.path.endsWith("nested.js")&&window.externalText!==undefined;const value=changed?window.externalText:data,offset=args.offset||0,end=Math.min(value.length,offset+(args.length||value.length));return {content:btoa(value.slice(offset,end)),next:end<value.length?end:null,version:changed?"external-version-"+(window.externalVersion||0):"fixture-version"}};case "file.write":window.writes.push(args.path);return {version:"saved",size:atob(args.content).length};
   default:throw Error("unexpected_operation");
  }};
  window.workspace=createWorkspace({t:k=>k,chatNavigation:{home:()=>{document.getElementById("home").hidden=false;document.getElementById("workspace").hidden=true;window.workspace.route()},back:()=>false},record:(...a)=>events.push(a),context:()=>({user:{sub:"fixture"},pathScope:{id:"root"}}),configure:()=>{window.repairCalled=true},permissions:()=>{},paired:()=>true,restore:async()=>{},request,closeMenus:()=>{},glyph});
  await window.workspace.open();
 });
 await page.locator(".aw").waitFor({state:"visible"});
 assert.ok(await page.locator("#repoBrandHome span").isVisible());
 if(viewport.width<760)await page.getByRole("button",{name:"Show chat sidebar",exact:true}).click();
 await page.locator(".awChatDock #home").waitFor();await page.evaluate(()=>{document.body.dataset.page="workspace";document.getElementById("home").hidden=true;document.getElementById("workspace").hidden=false;window.workspace.route()});await page.locator(".awChatDock #workspace").waitFor();assert.ok(await page.evaluate(()=>window.workspace.opened()),"chat route must keep workspace open");if(viewport.width>=760){const handle=page.getByRole("separator",{name:"Resize chat sidebar"});const before=await page.locator(".awChatDock").boundingBox();await handle.focus();await handle.press("ArrowLeft");const after=await page.locator(".awChatDock").boundingBox();assert.ok(after.width>before.width,"chat dock must resize");}// Exercise the shared batch layout within the real reparented dock, including narrow widths.
 await page.evaluate(async()=>{const {CORE}=await import("/linkcore.js");const list=document.createElement("div");list.id="fixtureBatch";list.className="wsList wsVirtual";list.dataset.mode="chat";list.style.setProperty("--ws-selection-size",CORE.workspace.batch.selectionSizePx+"px");list.style.setProperty("--ws-selection-gap",CORE.workspace.batch.selectionGapPx+"px");list.style.setProperty("--ws-message-gap",CORE.workspace.messages.gapPx+"px");for(const role of ["user","agent","system"]){const line=document.createElement("div");line.className="wsBatchLine";const check=document.createElement("button");check.className="wsBatchCheck";check.type="button";check.setAttribute("role","checkbox");check.setAttribute("aria-checked","false");check.setAttribute("aria-label",role);check.onclick=()=>{const selected=check.getAttribute("aria-checked")==="false";check.setAttribute("aria-checked",String(selected));check.textContent=selected?"✓":""};const content=document.createElement("div");content.className=role==="user"?"wsBatchContent":"wsMessageIdentity";content.dataset.messageRole=role;const card=document.createElement("article");card.className="wsCard";card.textContent="Long message ".repeat(20);content.append(card);line.append(check,content);list.append(line)}document.getElementById("workspace").append(list)});
 const boxes=page.locator("#fixtureBatch .wsBatchCheck");assert.equal(await boxes.count(),3);for(const check of await boxes.all()){assert.ok(await check.isVisible());await check.click();assert.equal(await check.getAttribute("aria-checked"),"true")}
 const batchGeometry=await page.locator("#fixtureBatch").evaluate(list=>[...list.querySelectorAll(".wsBatchLine")].map(line=>{const r=line.getBoundingClientRect(),a=line.firstElementChild.getBoundingClientRect(),b=line.lastElementChild.getBoundingClientRect();return a.width>0&&a.height>0&&a.left>=r.left-1&&a.right<=b.left+1&&b.right<=r.right+1}));assert.ok(batchGeometry.every(Boolean),JSON.stringify(batchGeometry));
 await page.getByRole("button",{name:"Hide chat sidebar",exact:true}).click();await page.getByRole("button",{name:"Show chat sidebar",exact:true}).click();assert.equal(await boxes.count(),3);for(const check of await boxes.all())assert.equal(await check.getAttribute("aria-checked"),"true");await page.locator("#fixtureBatch").evaluate(n=>n.remove());
 await page.locator("#fixtureChat").fill("preserve chat draft");await page.getByRole("button",{name:"Hide chat sidebar",exact:true}).click();await page.getByRole("button",{name:"Show chat sidebar",exact:true}).click();assert.equal(await page.locator("#fixtureChat").inputValue(),"preserve chat draft");await page.getByRole("button",{name:"Hide chat sidebar",exact:true}).click();
 const h=await page.locator("header").boundingBox(),pane=await page.locator(".aw").boundingBox();assert.ok(pane.y>=h.y+h.height-1,"header must not overlap workspace");
 await page.getByRole("button",{name:"Tools",exact:true}).click();
 const toolsMenu=page.locator(".awTools"),before=await toolsMenu.boundingBox();
 await toolsMenu.getByRole("button",{name:"Tool settings",exact:true}).click();
 assert.equal(await toolsMenu.getByRole("button",{name:"Save all",exact:true}).isVisible(),false);
 assert.equal(await toolsMenu.locator("input[type=range]:visible").count(),0);
 await toolsMenu.getByRole("button",{name:"PS window concurrency",exact:true}).click();
 await page.waitForFunction(()=>!document.querySelector("#awSchedulerCapacity").disabled);
 assert.equal(await toolsMenu.locator("input[type=range]:visible").count(),1);
 const after=await toolsMenu.boundingBox();assert.equal(after.x,before.x);assert.equal(after.width,before.width);
 await page.locator("#awSchedulerCapacity").evaluate(e=>{e.value="14";e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}))});
 await page.waitForFunction(()=>window.capacity===14);
 assert.equal(await toolsMenu.locator("output:visible").textContent(),"14");
 assert.ok(await page.evaluate(()=>window.workspaceEvents.some(e=>e[2]?.operation==="ps.scheduler.configure"&&e[2]?.phase==="saved"&&e[2]?.chainId)));
 await page.getByRole("button",{name:"Tools",exact:true}).click();
 await page.getByRole("button",{name:"Tools",exact:true}).click();
 assert.ok(await toolsMenu.getByRole("button",{name:"Save all",exact:true}).isVisible());
 await toolsMenu.getByRole("button",{name:"Tool settings",exact:true}).click();
 await toolsMenu.getByRole("button",{name:"Throughput",exact:true}).click();
 await page.waitForFunction(()=>!document.querySelector("#aw-throughputMiB").disabled);
 assert.equal(await toolsMenu.locator("input[type=range]:visible").count(),1);
 await page.locator("#aw-throughputMiB").evaluate(e=>{e.value="64";e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}))});
 await page.waitForFunction(()=>window.transferSettings.throughputMiB===64);
 await page.getByRole("button",{name:"Tools",exact:true}).click();await page.getByRole("button",{name:"Tools",exact:true}).click();await toolsMenu.getByRole("button",{name:"Tool settings",exact:true}).click();
 await toolsMenu.getByRole("button",{name:"Cumulative transfer limit",exact:true}).click();
 await page.waitForFunction(()=>!document.querySelector("#aw-limitMiB").disabled);
 await page.locator("#aw-limitMiB").evaluate(e=>{e.value="5";e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}))});
 await page.waitForFunction(()=>window.transferSettings.limitMiB===2048);
 assert.equal(await toolsMenu.locator("output:visible").textContent(),"2 GiB");
 await page.getByRole("button",{name:"Tools",exact:true}).click();await page.getByRole("button",{name:"Tools",exact:true}).click();await toolsMenu.getByRole("button",{name:"Tool settings",exact:true}).click();
 // Mock pinned external parser modules only; the actual viewer, fetch, version and download path remain real.
 await page.route("https://cdn.jsdelivr.net/npm/**",route=>{const u=route.request().url(),body=u.includes("/marked@")?'export const marked={parse:s=>"<p>"+s.replaceAll("&","&amp;").replaceAll("<","&lt;")+"</p>"}':u.includes("/dompurify@")?'export default {sanitize:s=>s}':'export default null';return route.fulfill({status:200,contentType:"text/javascript",headers:{"Access-Control-Allow-Origin":"*"},body})});
 await toolsMenu.getByRole("button",{name:"Agent tool specification",exact:true}).click();
 const manual=page.locator(".mdViewer[open]");await manual.waitFor();await manual.getByRole("button",{name:"Download",exact:true}).waitFor();
 const downloadPromise=page.waitForEvent("download");await manual.getByRole("button",{name:"Download",exact:true}).click();assert.equal((await downloadPromise).suggestedFilename(),"agent-manual（FromClusterNote）.md");
 await manual.getByRole("button",{name:"Close",exact:true}).first().click();assert.equal(await manual.count(),0);
 await page.getByRole("button",{name:"Open folder",exact:true}).first().click();
 await page.locator(".awPickerRow").getByText("C:\\Project",{exact:true}).click();
 await page.getByRole("button",{name:"Select folder",exact:true}).click();
 await page.locator(".awTree .awFileType").filter({hasText:"CPP"}).waitFor();
 const rootList=await page.evaluate(()=>window.workspace.agentContext().call("workspace_roots"));assert.equal(rootList.roots[0].rootId,"root1");
 const rootMenu=page.locator(".awTree>details>summary [data-aw-menu]").first();
 await rootMenu.click();await page.locator(".awContext").getByRole("button",{name:"New file",exact:true}).click();
 const naming=page.locator(".awTree .awNameInput");await naming.fill("bad/name");await naming.press("Enter");assert.equal(await naming.getAttribute("aria-invalid"),"true");await naming.fill("inline.txt");await naming.press("Enter");await page.locator(".awTree .awTreeName").getByText("inline.txt",{exact:true}).waitFor();
 const createdRow=page.locator(".awTree .awRow").filter({has:page.getByText("inline.txt",{exact:true})}).filter({has:page.locator("[data-aw-menu]")}).last();await createdRow.locator("[data-aw-menu]").click();await page.locator(".awContext").getByRole("button",{name:"Rename",exact:true}).click();await naming.fill("renamed.txt");await naming.press("Enter");await page.locator(".awTree .awTreeName").getByText("renamed.txt",{exact:true}).waitFor();
 await rootMenu.click();await page.locator(".awContext").getByRole("button",{name:"New folder",exact:true}).click();await naming.fill("cancelled");await naming.press("Escape");assert.equal(await naming.count(),0);assert.equal(await page.getByText("cancelled",{exact:true}).count(),0);
 await rootMenu.click();await page.locator(".awContext").getByRole("button",{name:"New folder",exact:true}).click();await naming.fill("inline-folder");await naming.press("Enter");await page.locator(".awTree .awTreeName").getByText("inline-folder",{exact:true}).waitFor();
 await page.locator(".awTree .awTreeName").getByText("main.js",{exact:true}).click();
 await page.locator(".awTab [role=tab]").filter({hasText:"main.js"}).waitFor();
 await page.locator(".awTree .awTreeName").getByText("main.cpp",{exact:true}).click();
 await page.locator(".awTab [role=tab]").filter({hasText:"main.cpp"}).waitFor();
 assert.equal(await page.locator(".awTab").count(),2);
 await page.locator(".awTree summary").filter({hasText:"src"}).last().click();await page.locator(".awTree .awTreeName").getByText("deep",{exact:true}).click();await page.locator(".awTree .awTreeName").getByText("nested.js",{exact:true}).click();await page.locator(".awTab [role=tab]").filter({hasText:"nested.js"}).waitFor();
 const result=await page.evaluate(async()=>{const access=window.workspace.agentContext(),list=await access.call("workspace_list_files");const target=list.files.find(d=>d.path.endsWith("nested.js"));const data=await access.call("workspace_read_file",{id:target.id,offset:0});let denied=false;try{await access.call("workspace_read_file",{id:"not-open",offset:0})}catch{denied=true}return {data,denied}});assert.equal(result.data.text,"const answer = 42;\n");assert.equal(result.denied,true);
 const smart=page.locator(".awEditor textarea:visible");await smart.fill("");await smart.press("{");assert.equal(await smart.inputValue(),"{}");await smart.press("Enter");assert.equal(await smart.inputValue(),"{\n    \n}");await smart.press("Backspace");assert.equal(await smart.inputValue(),"{\n\n}");await smart.fill("const n = 2;");const buffer=await page.evaluate(async()=>{const access=window.workspace.agentContext(),list=await access.call("workspace_list_files"),d=list.files.find(x=>x.path.endsWith("nested.js"));return access.call("workspace_read_buffer",{id:d.id,offset:0})});assert.equal(buffer.text,"const n = 2;");assert.equal(buffer.dirty,true);
 // MAP is a genuine canvas in the mobile-width dock; keep the same dirty editor.
 await page.getByRole("button",{name:"Show chat sidebar",exact:true}).click();
 await page.evaluate(async()=>{
  const {mountMap}=await import("/study-map.js"),{reconcile}=await import("/study-model.js");
  const style=document.createElement("link");style.rel="stylesheet";style.href="/study.css";await new Promise((resolve,reject)=>{style.onload=resolve;style.onerror=reject;document.head.append(style)});
  const attachment="att_00000000-0000-4000-8000-000000000001";
  const rows=new Map([["root",{id:"root",name:"Map root"}],["child",{id:"child",name:"Map child"}],[attachment,{id:attachment,kind:"attachment",name:"Example.pptx",size:16000000,mime:"application/octet-stream"}]]);
  const graph=reconcile([...rows.values()],{});
  localStorage.setItem("study.view.dock-fixture",JSON.stringify({s:1,x:9000,y:-9000,grid:true,curve:true}));
  document.body.dataset.page="home";document.body.dataset.study="map";document.getElementById("home").hidden=false;document.getElementById("workspace").hidden=true;
  window.testMap=mountMap({store:{key:"dock-fixture",graph,rows,refresh:async()=>false},t:k=>k,record:(...args)=>window.workspaceEvents.push(args),active:()=>true,chat:()=>{window.testMap.suspend();document.body.dataset.study="chat";document.body.dataset.page="workspace";document.getElementById("home").hidden=true;document.getElementById("workspace").hidden=false;window.workspace.route()}});
  window.workspace.route();
 });
 const dockMap=page.locator(".awChatScroll #studyMap");
 await dockMap.waitFor();await page.waitForFunction(()=>document.querySelector(".studyBoard [data-root]")?.getBoundingClientRect().width>0);
 const geometry=await page.evaluate(()=>{const m=document.querySelector("#studyMap").getBoundingClientRect(),d=document.querySelector(".awChatScroll").getBoundingClientRect(),b=document.querySelector(".studyTools").getBoundingClientRect();return {inside:m.left>=d.left-1&&m.right<=d.right+1&&m.top>=d.top-1&&m.bottom<=d.bottom+1,bar:Math.abs(b.bottom-d.bottom)<1,editor:document.querySelectorAll(".awTab").length}});
 assert.ok(geometry.inside&&geometry.bar&&geometry.editor===3,JSON.stringify(geometry));
 await page.waitForFunction(()=>document.querySelectorAll("#studyMap .studyBoard [data-node]").length===3);
 await page.locator('[data-tool="studyCanvasSettings"]').click();
 const nodeStyles=await page.evaluate(()=>{const board=document.querySelector(".studyBoard"),b=board.getBoundingClientRect(),nodes=[...board.querySelectorAll("[data-node]")];return {fit:nodes.every(n=>{const r=n.getBoundingClientRect();return r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1}),border:nodes.every(n=>{const s=getComputedStyle(n);return s.borderTopStyle==="solid"&&parseFloat(s.borderTopWidth)>=1&&s.backgroundColor!=="rgba(0, 0, 0, 0)"}),fitCount:window.workspaceEvents.filter(e=>e[1]==="learning.map.initial_fit").length,appearance:board.classList.contains("grid")&&document.querySelector("[data-tool=studyCurve]").getAttribute("aria-pressed")==="true",original:JSON.parse(localStorage.getItem("study.view.dock-fixture")).x}});
 assert.ok(nodeStyles.fit&&nodeStyles.border&&nodeStyles.fitCount===1&&nodeStyles.appearance&&nodeStyles.original===9000,JSON.stringify(nodeStyles));
 const mapRoot=page.locator("#studyMap [data-root]");
 await page.locator('[data-tool="studyToolbarBack"]').click();
 await mapRoot.click({button:"right"});await page.locator('.studyTools[data-level="node"]').waitFor();await page.locator('#studyMap [data-root][aria-pressed=true]').waitFor();
 const toolbarGeometry=await page.evaluate(()=>{const m=document.querySelector(".studyTools").getBoundingClientRect(),b=document.querySelector(".studyBoard").getBoundingClientRect(),d=document.querySelector(".awChatScroll").getBoundingClientRect();return {inside:m.left>=d.left-1&&m.right<=d.right+1&&m.top>=b.bottom-1&&m.bottom<=d.bottom+1,selected:document.querySelector("[data-root][data-node]").getAttribute("aria-pressed")==="true",noPopup:!document.querySelector(".studyPopup"),groups:[...document.querySelectorAll(".studyTools [data-tool]")].map(x=>x.dataset.tool)}});
 assert.ok(toolbarGeometry.inside&&toolbarGeometry.selected&&toolbarGeometry.noPopup,JSON.stringify(toolbarGeometry));
 assert.deepEqual(toolbarGeometry.groups,["studyToolbarBack","studyCreateGroup","studyManageGroup","studyStructureGroup"]);
 await page.locator('[data-tool="studyToolbarBack"]').click();await page.locator('[data-tool="studyToolbarBack"]').click();
 const camera=await page.locator(".studyLayer").evaluate(n=>n.style.transform);
 await mapRoot.click();await page.locator(".awChatScroll #workspace:visible").waitFor();
 await page.evaluate(()=>{document.body.dataset.page="home";document.body.dataset.study="map";document.getElementById("home").hidden=false;document.getElementById("workspace").hidden=true;window.testMap.resume();window.workspace.route()});
 await dockMap.waitFor();await page.waitForSelector("#studyMap:not([data-verifying])");
 assert.equal(await page.locator(".studyLayer").evaluate(n=>n.style.transform),camera);
 assert.equal(await page.evaluate(()=>window.workspaceEvents.filter(e=>e[1]==="learning.map.initial_fit").length),1);
 await page.getByRole("button",{name:"Hide chat sidebar",exact:true}).click();
 await page.getByRole("button",{name:"Show chat sidebar",exact:true}).click();await dockMap.waitFor();
 assert.equal(await page.evaluate(()=>document.querySelectorAll("#studyMap").length),1);
 await page.evaluate(()=>{window.testMap.destroy();delete document.body.dataset.study;document.body.dataset.page="workspace";document.getElementById("home").hidden=true;document.getElementById("workspace").hidden=false;window.workspace.route()});
 await page.getByRole("button",{name:"Hide chat sidebar",exact:true}).click();
 assert.equal(await smart.inputValue(),"const n = 2;");assert.equal(await page.locator(".awTab").count(),3);

 await page.getByRole("button",{name:"Tools",exact:true}).click();await page.getByRole("button",{name:"Save all",exact:true}).click();await page.waitForFunction(()=>window.writes.some(p=>p.endsWith("nested.js")));
 await page.waitForFunction(()=>window.watchRequests>0);
 await page.evaluate(()=>{window.watchLists.length=0;window.externalFile="outside.js";window.externalChange("src\\deep\\outside.js")});
 await page.locator(".awTree .awTreeName").getByText("outside.js",{exact:true}).waitFor();
 const lists=await page.evaluate(()=>window.watchLists.slice());assert.ok(lists.some(p=>p.endsWith("\\src\\deep")));assert.ok(!lists.includes("C:\\Project"),"a nested change must not refresh the root listing");
 await smart.fill("unsaved local draft");await page.evaluate(()=>{window.externalText="const external = true;\n";window.externalChange("src\\deep\\nested.js","modify")});
 await page.waitForFunction(()=>window.workspaceEvents.some(e=>e[2]?.operation==="disk.sync"&&e[2]?.ok===true));assert.equal(await smart.inputValue(),"unsaved local draft");
 await smart.fill("const n = 2;");await page.getByRole("button",{name:"Tools",exact:true}).click();await page.getByRole("button",{name:"Save all",exact:true}).click();
 await page.waitForFunction(()=>document.querySelector(".awTab[data-active=true]")?.dataset.dirty==="false");
 await page.evaluate(()=>{const sync=document.querySelector(".awFooter input[type=checkbox]"),confirm=window.confirm;window.confirm=()=>true;sync.checked=true;sync.dispatchEvent(new Event("change"));window.confirm=confirm;window.externalVersion=1;window.externalText="x".repeat(70000);window.externalChange("src\\deep\\nested.js","change")});
 await page.waitForFunction(()=>document.querySelector(".awEditor .awPaged:not([hidden]) .awPage:not([hidden])")&&document.querySelector(".awEditor .awPaged:not([hidden]) textarea")?.value.startsWith("xxxxx"));assert.ok((await smart.inputValue()).length<70000);
 await page.evaluate(()=>{window.externalVersion=2;window.externalText="external small";window.externalChange("src\\deep\\nested.js","change")});
 await page.waitForFunction(()=>document.querySelector(".awEditor textarea:not([hidden])")&&Array.from(document.querySelectorAll(".awEditor textarea")).some(a=>a.value==="external small"));assert.equal(await smart.inputValue(),"external small");assert.equal(await page.locator(".awEditor .awPage:visible").count(),0);
 await page.evaluate(()=>{const sync=document.querySelector(".awFooter input[type=checkbox]");sync.checked=false;sync.dispatchEvent(new Event("change"))});
 await page.getByRole("button",{name:"Refresh",exact:true}).first().click();assert.equal(await page.locator(".awTree details[open]").count(),0);
 assert.equal(await page.locator(".awTab").count(),3);
 const palette=await page.locator(".awTabs").evaluate(e=>getComputedStyle(e).scrollbarColor);assert.notEqual(palette,"auto");
 await page.locator(".awTab [role=tab]").filter({hasText:"main.cpp"}).click();
 await page.getByRole("button",{name:"Hide Explorer",exact:true}).click();assert.equal(await page.locator(".awExplorer").isVisible(),false);
 assert.ok(await page.locator(".awTab [role=tab]").filter({hasText:"main.cpp"}).isVisible());
 await page.getByRole("button",{name:"Show Explorer",exact:true}).click();assert.ok(await page.locator(".awExplorer").isVisible());
 await page.getByRole("button",{name:"Tools",exact:true}).click();await page.getByRole("button",{name:"Close all",exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll(".awTab").length===0);
 await page.evaluate(()=>{window.failLocations=true});
 await page.getByRole("button",{name:"Open file",exact:true}).first().click();
 await page.getByRole("button",{name:"Reconfigure Local Agent",exact:true}).waitFor();
 await page.getByRole("button",{name:"Cancel",exact:true}).click();
 assert.equal(await page.locator(".awPicker").isVisible(),false);
 await page.evaluate(()=>window.workspace.clear());assert.ok(await page.locator("main>#workspace").isVisible());assert.equal(await page.locator(".awChatScroll[data-mounted]").count(),0);assert.equal(errors.length,0,errors.join("\n"));console.log("workspace browser smoke passed",viewport);
 await page.close();
 }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
