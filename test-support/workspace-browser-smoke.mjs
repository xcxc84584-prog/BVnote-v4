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
 await page.evaluate(async()=>{
  const {createWorkspace}=await import("/agent-workspace/index.js");const root="C:\\Project",file=root+"\\main.js",file2=root+"\\main.cpp";
  const items=[{kind:"directory",name:"src"},{kind:"file",name:"main.cpp"},{kind:"file",name:"main.js"}],data="const answer = 42;\n",events=[];
  window.workspaceEvents=events;window.writes=[];window.watchRevision=0;window.watchEvents=[];window.watchLists=[];window.watchRequests=0;window.externalChange=(name,kind="rename")=>{window.watchEvents.push({revision:++window.watchRevision,kind,relative:name})};
  const glyph=()=>{const node=document.createElement("span");node.className="agentGlyph";node.innerHTML='<svg viewBox="0 0 24 24"><path d="M3 3h18v18H3z" fill="none" stroke="currentColor"/></svg>';return node};
  const request=async(method,args)=>{switch(method){
   case "local.status":return {deviceId:"fixture-device",authorized:true,terminalReady:false,workspaceCapabilities:["root.changes"],roots:[{rootId:"root1",revision:window.watchRevision,watching:true}]}; // old optional flag deliberately omitted
   case "root.changes":{window.watchRequests++;await new Promise(resolve=>setTimeout(resolve,100));const cursor=args.cursors.find(x=>x.rootId==="root1")?.revision??0;return {deviceId:"fixture-device",authorized:true,terminalReady:false,roots:[{rootId:"root1",revision:window.watchRevision,watching:true,full:false,changes:window.watchEvents.filter(e=>e.revision>cursor)}]}}
   case "root.locations":if(window.failLocations)throw Error("invalid_operation");return {locations:[{path:root,kind:"directory"}]};
   case "root.browse":return {path:root,parent:"C:\\",items,next:null};
   case "root.open":return {rootId:"root1",absolutePath:root,deviceId:"fixture-device",revision:0,watching:true};
   case "root.close":return {ok:true};
   case "root.list":return {roots:[{rootId:"root1",absolutePath:root,deviceId:"fixture-device",revision:0,watching:true}]};
   case "file.create":case "folder.create":items.push({kind:method==="file.create"?"file":"directory",name:args.path.split("\\").at(-1)});return {ok:true};
   case "file.rename":{const item=items.find(i=>i.name===args.path.split("\\").at(-1));if(!item)throw Error("not_found");item.name=args.destination.split("\\").at(-1);return {ok:true}}
   case "file.list":{window.watchLists.push(args.path);return {items:args.path===root?items:args.path===root+"\\src"?[{kind:"directory",name:"deep"}]:args.path===root+"\\src\\deep"?[{kind:"file",name:"nested.js"},...(window.externalFile?[{kind:"file",name:window.externalFile}]:[])]:[],next:null}};
   case "file.stat":{const changed=args.path.endsWith("nested.js")&&window.externalText!==undefined;return {kind:"file",path:args.path,size:changed?window.externalText.length:data.length,version:changed?"external-version":"fixture-version"}};
   case "file.read":{const changed=args.path.endsWith("nested.js")&&window.externalText!==undefined;return {content:btoa(changed?window.externalText:data),next:null,version:changed?"external-version":"fixture-version"}};case "file.write":window.writes.push(args.path);return {version:"saved",size:atob(args.content).length};
   default:throw Error("unexpected_operation");
  }};
  window.workspace=createWorkspace({chatNavigation:{home:()=>{document.getElementById("home").hidden=false;document.getElementById("workspace").hidden=true;window.workspace.route()},back:()=>false},record:(...a)=>events.push(a),context:()=>({user:{sub:"fixture"},pathScope:{id:"root"}}),configure:()=>{window.repairCalled=true},permissions:()=>{},paired:()=>true,restore:async()=>{},request,closeMenus:()=>{},glyph});
  await window.workspace.open();
 });
 await page.locator(".aw").waitFor({state:"visible"});
 assert.ok(await page.locator("#repoBrandHome span").isVisible());
 if(viewport.width<760)await page.getByRole("button",{name:"Show chat sidebar",exact:true}).click();
 await page.locator(".awChatDock #home").waitFor();await page.evaluate(()=>{document.body.dataset.page="workspace";document.getElementById("home").hidden=true;document.getElementById("workspace").hidden=false;window.workspace.route()});await page.locator(".awChatDock #workspace").waitFor();assert.ok(await page.evaluate(()=>window.workspace.opened()),"chat route must keep workspace open");if(viewport.width>=760){const handle=page.getByRole("separator",{name:"Resize chat sidebar"});const before=await page.locator(".awChatDock").boundingBox();await handle.focus();await handle.press("ArrowLeft");const after=await page.locator(".awChatDock").boundingBox();assert.ok(after.width>before.width,"chat dock must resize");}await page.locator("#fixtureChat").fill("preserve chat draft");await page.getByRole("button",{name:"Hide chat sidebar",exact:true}).click();await page.getByRole("button",{name:"Show chat sidebar",exact:true}).click();assert.equal(await page.locator("#fixtureChat").inputValue(),"preserve chat draft");await page.getByRole("button",{name:"Hide chat sidebar",exact:true}).click();
 const h=await page.locator("header").boundingBox(),pane=await page.locator(".aw").boundingBox();assert.ok(pane.y>=h.y+h.height-1,"header must not overlap workspace");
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
 await page.getByRole("button",{name:"Tools",exact:true}).click();await page.getByRole("button",{name:"Save all",exact:true}).click();await page.waitForFunction(()=>window.writes.some(p=>p.endsWith("nested.js")));
 await page.waitForFunction(()=>window.watchRequests>0);
 await page.evaluate(()=>{window.watchLists.length=0;window.externalFile="outside.js";window.externalChange("src\\deep\\outside.js")});
 await page.locator(".awTree .awTreeName").getByText("outside.js",{exact:true}).waitFor();
 const lists=await page.evaluate(()=>window.watchLists.slice());assert.ok(lists.some(p=>p.endsWith("\\src\\deep")));assert.ok(!lists.includes("C:\\Project"),"a nested change must not refresh the root listing");
 await smart.fill("unsaved local draft");await page.evaluate(()=>{window.externalText="const external = true;\n";window.externalChange("src\\deep\\nested.js","modify")});
 await page.waitForFunction(()=>window.workspaceEvents.some(e=>e[2]?.operation==="disk.sync"&&e[2]?.ok===true));assert.equal(await smart.inputValue(),"unsaved local draft");
 await smart.fill("const n = 2;");await page.getByRole("button",{name:"Tools",exact:true}).click();await page.getByRole("button",{name:"Save all",exact:true}).click();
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
