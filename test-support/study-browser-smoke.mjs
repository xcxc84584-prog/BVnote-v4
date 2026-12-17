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
 {
  const study=await studyRoot(root,user.sub);
  await createRepository(study,user.sub,{name:"Calculus"});
 }
 page("home");await repoUI.load(root,user.sub);
 window.fixture={root,userSessions,version:CORE.version,repoUI,agentStorage,record,t};
};
window.simulateLocalMoveFailure=async()=>{
 const suffix="?v="+CORE.version.replaceAll(".","");
 const {createRepository,childRepositoryScope}=await import("./repositories.js"+suffix);
 const {writeStorageFile}=await import("./storage-json.js"+suffix);
 const h=root,owner=user.sub,parent=await createRepository(h,owner,{name:"Repair parent"}),row=await createRepository(h,owner,{name:"Repair source"});
 const source=await h.getDirectoryHandle(CORE.repositories.directory),original=await source.getDirectoryHandle(row.id);
 const scope=await childRepositoryScope(h,owner,parent.id),target=await scope.getDirectoryHandle(CORE.repositories.directory,{create:true}),copy=await target.getDirectoryHandle(row.id,{create:true});
 await writeStorageFile(original,"payload.bin","source intact");
 await writeStorageFile(copy,"payload.bin","partial destination");
 await writeStorageFile(h,".cluster-note-relocation.json",JSON.stringify({schema:1,owner,status:"active",path:"",parentId:parent.id,sourceOrder:[parent.id,row.id],targetOrder:[],items:[{id:row.id,phase:"copying",legacy:false}]}));
 repoUI.clear();root=null;page("setup");
 try{await activate(h,false);throw Error("expected recovery failure")}catch(e){if(!e.recoveryRequired)throw e}
 window.verifyLocalRepair=async()=>{
  const journal=JSON.parse(await (await (await h.getFileHandle(".cluster-note-relocation.json")).getFile()).text());
  const backup=await (await h.getDirectoryHandle(".cluster-note-recovery")).getDirectoryHandle(journal.recoveryCopies[0].name);
  return journal.status==="rolledBack"&&await (await (await original.getFileHandle("payload.bin")).getFile()).text()==="source intact"&&await (await (await backup.getFileHandle("payload.bin")).getFile()).text()==="partial destination";
 };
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
  await route.fulfill({contentType:type,body:file===resolve(root,"app.js")?data.toString()+"\n"+fixture:data});
 }catch{await route.fulfill({status:404})}
});}
async function start(developer){
 await page.goto("http://localhost/");
 await page.waitForFunction(()=>window.startStudyTest!==undefined);
 await page.evaluate(d=>window.startStudyTest(d),developer);
 await page.getByText("General",{exact:true}).first().waitFor();
 await page.evaluate(()=>fixture.agentStorage.button.click());
 assert.equal(await page.locator('[data-feature="study"]').count(),0);
}
// Hold OPFS work at the real repository lock, independent of device speed.
async function blockWrites(){
 await page.evaluate(()=>new Promise(ready=>{
  navigator.locks.request("cluster-note-repository-structure",()=>new Promise(resolve=>{
   window.releaseLock=resolve;ready();
  }));
 }));
}
async function releaseWrites(waitForMap=true){
 await page.evaluate(()=>window.releaseLock());
 if(waitForMap)await page.waitForSelector("#studyMap:not([aria-busy])");
}
const tool=key=>page.locator('[data-tool="'+key+'"]');
async function mainTools(){for(let i=0;i<5&&await page.locator('.studyTools[data-level="main"]').count()===0;i++)await tool("studyToolbarBack").click();await page.locator('.studyTools[data-level="main"]').waitFor()}
async function canvasTools(){if(await page.locator('.studyTools[data-level="canvas"]').count())return;await mainTools();await tool("studyCanvasSettings").click()}
async function nodeTool(key){
 const groups={studyChild:"studyCreateGroup",studyPeer:"studyCreateGroup",studyAttachment:"studyCreateGroup",studyRename:"studyManageGroup",studyCopy:"studyManageGroup",studyDelete:"studyManageGroup",studyMove:"studyStructureGroup",studyLink:"studyStructureGroup",ws_view:"studyFileGroup",ws_download:"studyFileGroup",studyAddFiles:"studyFileGroup"};
 if(!await tool(key).count())await tool(groups[key]).click();
 await tool(key).click();
}
async function assertMiniProgress(title){
 const panel=page.locator('.studyNodeProgress[data-state="working"]');
 await panel.waitFor();
 assert.equal(await panel.locator("strong").textContent(),title);
 assert.equal(await page.locator(".cnLoadingScreen[open],#repoCreateDialog[open],#manageDeleteDialog[open],.studyAttachmentDialog[open]").count(),0);
 assert.ok(await panel.evaluate(d=>{const r=d.getBoundingClientRect(),b=d.closest(".studyBoard").getBoundingClientRect();return getComputedStyle(d).pointerEvents==="none"&&r.left>=b.left&&r.left-b.left<24&&r.bottom<=b.bottom&&b.bottom-r.bottom<24&&getComputedStyle(document.querySelector("header")).visibility==="visible"}));
 await canvasTools();const grid=page.locator('[data-tool="studyGrid"]'),before=await grid.getAttribute("aria-pressed");await grid.click();
 await page.waitForFunction(previous=>document.querySelector('[data-tool="studyGrid"]').getAttribute("aria-pressed")!==previous,before);
 await grid.click();await page.waitForFunction(previous=>document.querySelector('[data-tool="studyGrid"]').getAttribute("aria-pressed")===previous,before);
}
async function assertFullLoading(selector){
 const loading=page.locator(selector);
 await loading.waitFor();
 assert.equal(await loading.locator("h1").textContent(),"Cluster Note");
 assert.equal(await loading.locator("svg.logo").count(),1);
 assert.equal(await loading.locator("progress").count(),1);
 assert.ok(await loading.evaluate(d=>{
  const r=d.getBoundingClientRect(),css=getComputedStyle(d),header=document.querySelector("header"),map=document.getElementById("studyMap"),chat=document.getElementById("workspace");
  return d.matches(":modal")&&Math.abs(r.left)<1&&Math.abs(r.top)<1&&Math.abs(r.right-innerWidth)<1&&Math.abs(r.bottom-innerHeight)<1&&css.backgroundColor===getComputedStyle(document.body).backgroundColor&&
    [header,map,chat].filter(Boolean).every(e=>getComputedStyle(e).visibility==="hidden")&&
    document.elementFromPoint(innerWidth-10,10)===d;
 }));
 await page.keyboard.press("Escape");
 assert.ok(await loading.evaluate(d=>d.open));
}
try{
 await serve();
 await start(false);
 await page.click("#repoAgent");
 const row=page.getByText("Calculus",{exact:true}).first();
 await row.waitFor();
 await blockWrites();
 await row.click();
 await assertFullLoading(".studyLoading[open]");
 assert.ok(await page.locator(".studyLoading progress").evaluate(b=>b.value>0&&b.value<b.max));
 await releaseWrites();
 await page.waitForSelector(".studyLoading",{state:"detached"});
 await page.waitForSelector("#studyMap:not([data-verifying])");
 for(const width of [320,360,390,430,844,1280]){
  await page.setViewportSize({width,height:width===844?390:740});
  await page.waitForTimeout(60);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await page.locator("#studyMenu,#studyEdit,#studyBack").count(),0);
  assert.equal(await page.locator(".studyTools button").count(),3);
  assert.ok(await page.evaluate(()=>{
   const bar=document.querySelector(".studyTools"),r=bar.getBoundingClientRect();
   return Math.abs(r.bottom-innerHeight)<1&&r.width===innerWidth&&
    [...bar.querySelectorAll("button")].every(b=>b.scrollWidth<=b.clientWidth+1);
  }));
 }
 await page.setViewportSize({width:390,height:844});
 await canvasTools();await tool("studyFit").click();
 await page.click('[data-tool="studyCurve"]');
 await page.click('[data-tool="studyGrid"]');
 await page.waitForSelector('[data-tool="studyCurve"][aria-pressed=true]');
 await page.waitForSelector('[data-tool="studyGrid"][aria-pressed=false]');
 assert.ok(await page.evaluate(()=>[...document.querySelectorAll(".studyTools svg")].every(svg=>{
  const css=getComputedStyle(svg);
  return css.backgroundColor==="rgba(0, 0, 0, 0)"&&css.boxShadow==="none"&&svg.getAttribute("stroke-width")==="1.7";
 })));
 const rootButton=page.locator("[data-root][data-node]");
 await rootButton.hover();
 await page.mouse.down();
 await page.waitForFunction(()=>!!document.querySelector(".studyTools[data-level=node] button:disabled"));
 await page.mouse.up();
 await page.waitForSelector('[data-tool="studyCreateGroup"]:enabled');
 await nodeTool("studyChild");
 await page.waitForSelector("#repoCreateDialog[open]");
 await page.fill("#repoName","Limits");
 await blockWrites();
 await page.click("#repoSubmit");
 await assertMiniProgress("Creating node");
 await page.waitForSelector(".studyNodeCreating:disabled");
 await releaseWrites();
 await page.waitForSelector('.studyNodeProgress[data-state="complete"]');
 await page.waitForSelector(".studyBoard button:nth-of-type(2)");
 await canvasTools();await tool("studyArrange").click();
 await page.waitForSelector('[data-tool="studyArrange"][title="Undo layout"]');
 await canvasTools();await tool("studyArrange").click();
 await page.waitForSelector('[data-tool="studyArrange"][title="Auto arrange"]');
 // Multi -> long press -> single; leaving the subtree removes selected effects.
 await mainTools();await tool("studyNodeActions").click();await tool("studyMultiSelect").click();
 await rootButton.click();await page.getByText("Limits",{exact:true}).first().click();
 await page.waitForFunction(()=>document.querySelectorAll(".studyBoard [data-node][aria-pressed=true]").length===2);
 await rootButton.hover();await page.mouse.down();
 await page.waitForSelector('.studyTools[data-level="node"]');await page.mouse.up();
 await page.waitForFunction(()=>document.querySelectorAll(".studyBoard [data-node][aria-pressed=true]").length===1);
 assert.equal(await rootButton.getAttribute("aria-pressed"),"true");
 await mainTools();await page.waitForFunction(()=>!document.querySelector(".studyBoard [data-node][aria-pressed=true]"));
 // Delay actual entry-directory initialization, not the animation.
 await page.evaluate(()=>{
  const proto=FileSystemDirectoryHandle.prototype,original=proto.getDirectoryHandle;
  let release;const gate=new Promise(resolve=>{release=resolve});
  proto.getDirectoryHandle=async function(name,options){if(name==="entries")await gate;return original.call(this,name,options)};
  window.releaseChatLoad=()=>{proto.getDirectoryHandle=original;release()};
 });
 await page.getByText("Limits",{exact:true}).first().tap();
 await assertFullLoading(".wsOpening[open]");
 await page.evaluate(()=>window.releaseChatLoad());
 await page.waitForSelector(".wsOpening[open]",{state:"detached"});
 await page.waitForSelector("#workspace textarea:enabled");
 assert.equal(await page.locator("#studyBack").count(),0);
 // A real child chat uses the verified MAP root. Replace only network and paid provider.
 const grantId=await page.evaluate(()=>crypto.randomUUID());
 await page.route("**/user/agent/plugin/status",route=>route.fulfill({json:{storageReady:true,oauthReady:true,grants:[{id:grantId,permissions:["read","write","execute"],created_at:new Date().toISOString()}]}}));
 let sent=false,complete=false,modelClaim=false,mapClaim=false,mapOnlyConnected=false;
 await page.route("**/user/aci",route=>{
  const {name,args,workOnly,mapOnly}=route.request().postDataJSON();
  let json={};
  if(name==="connect"&&mapOnly)mapOnlyConnected=true;
  if(name==="task_list")json={items:[]};
  if(name==="task_publish")json={id:"self-work",state:"PENDING"};
  if(name==="map_info")json={id:"self-map",state:"PENDING"};
  if(name==="task_claim"&&args?.task_id==="self-work"){modelClaim=workOnly===true;json={task:{id:"self-work",lease:"work-lease",name:"task_publish",args:{prompt:"prepare"}}}}
  else if(name==="task_claim"&&args?.task_id==="self-map"){mapClaim=workOnly!==true;json={task:{id:"self-map",lease:"map-lease",name:"map_info",args:{operation_id:"self-map"}}}}
  else if(name==="task_claim"&&!mapOnly&&!sent){sent=true;json={task:{id:"t",lease:"l",name:"agent_trigger",args:{prompt:"test prompt",level:6}}}}
  if(name==="task_complete"){if(args.task_id==="t")complete=args.result==="test answer";json={id:args.task_id,state:"DONE",result:args.result}}
  return route.fulfill({json});
 });
 await page.evaluate(async()=>{
  const {repoUI,agentStorage,version,userSessions}=fixture;
  const suffix="?v="+version.replaceAll(".","");
  const {bindAgentRepository}=await import("./plugin-repository-picker.js"+suffix);
  const {listRepositories}=await import("./repositories.js"+suffix);
  const root=repoUI.study,owner="fixture",row=(await listRepositories(root,owner,false))[0];
  userSessions.get=async()=>({token:"fixture"});
  bindAgentRepository({localRoot:root,user:{sub:owner}},[row.id],[row.name]);
  const config=agentStorage.aiConfig;
  window.keyReady=false;config.ready=()=>window.keyReady;window.originalAgentConfigOpen=config.open;config.open=(complete,options)=>{window.pendingAgentConfig=complete;window.agentConfigMatch=options?.match;return Promise.resolve()};
  window.turns=[];
  config.ask=async({prompt,level,delegated,board,signal,onEvent})=>{
   turns.push({prompt,level,delegated});
   // The model is deliberately still busy. Its own pending dependency and
   // MAP command must complete without waiting for the idle-only poller.
   const p=await board.call("task_publish",{operation_id:"self-work",prompt:"prepare"},signal);
   const {task}=await board.call("task_claim",{task_id:p.id},signal);
   if(task?.id!==p.id)throw Error("self claim failed");
   const done=await board.call("task_complete",{task_id:task.id,lease_id:task.lease,result:"prepared"},signal);
   if(done.state!=="DONE")throw Error("dependency completion failed");
   const info=await board.call("map_info",{operation_id:"self-map"},signal);
   if(info.state!=="DONE"||!JSON.parse(info.result).rootId)throw Error("MAP self execution failed");
   window.selfDone=true;
   onEvent?.("ai_model_response",{inputTokens:123,outputTokens:45,ok:true});
   return "test answer";
  };
  const {studyStore}=await import("./study-store.js"+suffix),{mapCommand}=await import("./map-agent.js"+suffix);
  const store=await studyStore(root,owner,row,()=>true);
  const invoke=(name,args)=>mapCommand({store,root,owner,valid:()=>true,invalidate:()=>{}},name,args);
  const n=await invoke("map_create_node",{parent_id:row.id,name:"Temporary"});
  await invoke("map_move_node",{node_id:n.id,x:30,y:44});
  await invoke("map_rename_node",{node_id:n.id,name:"Temporary2"});
  await invoke("map_link_nodes",{source_id:n.id,target_id:row.id,action:"add"});
  await invoke("map_send_message",{node_id:n.id,content:"test"});
  const messages=await invoke("map_list_messages",{node_id:n.id});
  if(messages.items[0]?.text!=="test")throw Error("message");
  const file=await invoke("map_create_attachment",{parent_id:n.id,filename:"a.txt",content:"aGk="});
  if((await invoke("map_read_attachment",{node_id:file.id})).content!=="aGk=")throw Error("attachment");
  const stale=structuredClone(store.graph);
  await store.appendAttachments(file.id,[new File(["more"],"b.txt",{type:"text/plain"})]);
  let staleRejected=false;try{await store.commit(stale)}catch(e){staleRejected=e.message==="studyConflict"}if(!staleRejected)throw Error("stale graph accepted");
  const first=await invoke("map_get_node",{node_id:file.id,limit:1});
  if(first.fileCount!==2||first.files.length!==1||first.nextFileCursor!==1)throw Error("attachment pagination");
  const second=await invoke("map_get_node",{node_id:file.id,cursor:first.nextFileCursor,limit:1});
  if((await invoke("map_read_attachment",{node_id:file.id,file_id:second.files[0].id})).content!=="bW9yZQ==")throw Error("multi file read");
  const child=await invoke("map_create_node",{parent_id:file.id,name:"Attachment child"});
  const reopened=await studyStore(root,owner,row,()=>true);
  if(reopened.graph.nodes.find(x=>x.id===child.id)?.parent!==file.id)throw Error("attachment child persistence");
  if((await reopened.readAttachment(file.id,second.files[0].id)).name!=="b.txt")throw Error("file name persistence");
  const target=second.files[0];const renamed=await store.renameAttachmentFile(file.id,target.id,"renamed.txt");
  if(renamed.name!==file.name||renamed.files.find(f=>f.id===target.id).name!=="renamed.txt")throw Error("independent rename");
  const source=await store.readAttachment(file.id,target.id),expected=renamed.files.find(f=>f.id===target.id);
  const edited=await store.replaceAttachmentFile(file.id,target.id,new Blob(["edited body"]),source,expected);
  if(edited.cleanupFailed||edited.node.files.find(f=>f.id===target.id).size!==11)throw Error("edit metadata");
  if(await (await store.readAttachment(file.id,target.id)).text()!=="edited body")throw Error("edit persistence");
  let conflict=false;try{await store.replaceAttachmentFile(file.id,target.id,new Blob(["stale"]),source,expected)}catch(e){conflict=e.message==="file_changed"}if(!conflict)throw Error("stale edit accepted");
  const reopenedEdit=await studyStore(root,owner,row,()=>true);if(await (await reopenedEdit.readAttachment(file.id,target.id)).text()!=="edited body")throw Error("edit reopen");

  let rejectedAll=false;try{await store.removeAttachments(file.id,[first.files[0].id,second.files[0].id])}catch(e){rejectedAll=e.message==="studyKeepFile"}if(!rejectedAll)throw Error("all files removed");
  const removed=await store.removeAttachments(file.id,[second.files[0].id]);if(removed.node.files.length!==1||removed.cleanupFailed)throw Error("attachment removal");
  let rejectedRemoved=false;try{await store.readAttachment(file.id,second.files[0].id)}catch{rejectedRemoved=true}if(!rejectedRemoved)throw Error("removed file accessible");
  await invoke("map_delete_node",{node_id:child.id});
  for(const id of [row.id,"not-a-member"]){
   let rejected=false;
   try{await invoke("map_delete_node",{node_id:id})}catch{rejected=true}
   if(!rejected)throw Error("invalid delete accepted");
  }
  await invoke("map_delete_node",{node_id:file.id});
  if(await store.retryCleanup()!==0)throw Error("attachment cleanup incomplete");
  await invoke("map_delete_node",{node_id:n.id});
 });
 await page.evaluate(()=>document.getElementById("wsAgentManagementDialog").showModal());
 const responseToggle=page.locator("#wsAgentResponseToggle");
 assert.ok(await responseToggle.isEnabled());assert.ok(!await responseToggle.isChecked());
 assert.ok(await page.locator("#wsAgentResponseState").isVisible());
 await responseToggle.click();
 await page.waitForFunction(()=>typeof window.pendingAgentConfig==="function"&&window.agentConfigMatch===true);
 assert.ok(!await responseToggle.isChecked());
 // Cancelled verification must not grant response permission.
 await page.evaluate(()=>{window.pendingAgentConfig=null;document.getElementById("wsAgentManagementDialog").showModal()});
 await responseToggle.click();
 await page.waitForFunction(()=>typeof window.pendingAgentConfig==="function");
 await page.evaluate(()=>{window.keyReady=true;document.dispatchEvent(new Event("aiagentchange"));window.pendingAgentConfig();fixture.agentStorage.aiConfig.open=window.originalAgentConfigOpen});
 assert.ok(await responseToggle.isChecked());assert.ok(!await page.locator("#wsAgentResponseState").isVisible());
 await page.evaluate(()=>document.getElementById("wsAgentManagementDialog").close());
 await page.evaluate(()=>[...document.querySelectorAll("button")].find(b=>b.textContent==="Task board").click());
 await page.waitForFunction(()=>document.querySelector(".aciBoard").innerText.includes("MAP connected"));
 assert.ok(mapOnlyConnected);assert.equal(await page.evaluate(()=>window.turns.length),0);
 await page.getByRole("button",{name:"Enable collaboration"}).click();
 await page.waitForFunction(()=>window.turns.length===1);
 await page.waitForFunction(()=>document.body.innerText.includes("Stop collaboration"));
 assert.deepEqual(await page.evaluate(()=>window.turns),[{prompt:"test prompt",level:6,delegated:true}]);
 for(let i=0;i<40&&!complete;i++)await page.waitForTimeout(50);
 assert.ok(complete);
 assert.ok(modelClaim&&mapClaim&&await page.evaluate(()=>window.selfDone===true));
 assert.equal(await page.locator(".wsTokenUsage").getAttribute("data-input-total"),"123");
 assert.equal(await page.locator(".wsTokenUsage").getAttribute("data-output-total"),"45");
 await page.getByRole("button",{name:"Stop collaboration"}).click();
 await page.evaluate(()=>document.querySelector(".aciBoard").close());
 await blockWrites();
 await page.click("#repoBrandHome");
 await page.waitForSelector("#studyMap[data-verifying=true]");
 assert.equal(await page.locator(".cnLoadingScreen[open]").count(),0);
 assert.equal(await page.locator(".studyBoard button").count(),2);
 assert.ok(await page.isVisible("#studyMap"));
 // Canvas is visible while the actual read lock is held, without permitting stale edits.
 await canvasTools();const grid=page.locator('[data-tool="studyGrid"]'),gridBefore=await grid.getAttribute("aria-pressed");
 await grid.click();await page.waitForFunction(v=>document.querySelector('[data-tool="studyGrid"]').getAttribute("aria-pressed")!==v,gridBefore);
 await page.locator(".studyBoard button").filter({hasText:"Limits"}).click();
 assert.equal(await page.locator(".studyLoading[open],.wsOpening[open]").count(),0);
 assert.equal(await page.locator("#studyMap[data-verifying=true]").count(),1);
 await releaseWrites();
 await page.waitForSelector("#studyMap:not([data-verifying])");
 const session=await page.context().newCDPSession(page);
 const touch=(type,touchPoints=[])=>session.send("Input.dispatchTouchEvent",{type,touchPoints});
 async function holdNode(name,drag=false){
  await page.waitForSelector("#studyMap:not([aria-busy]):not([data-verifying])");
  const node=page.locator(".studyBoard button:not(.studyNodePending):enabled").filter({hasText:name});
  // A just-created node can be culled for one frame when its preview is replaced.
  // Fit the committed canvas before sampling the actual touch coordinates.
  await canvasTools();await tool("studyFit").click();
  await node.waitFor({state:"visible"});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const b=await node.boundingBox();
  assert.ok(b,"Visible committed node: "+name);assert.ok(await node.evaluate(e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest("[data-node]")===e}),"Fit must make requested node hit-testable: "+name);
  const x=b.x+b.width/2,y=b.y+b.height/2;
  await touch("touchStart",[{x,y}]);
  if(drag)await touch("touchMove",[{x:x+22,y}]);
  await page.waitForTimeout(530);
  await touch("touchEnd");
  if(drag){
   assert.equal(await page.locator('.studyTools[data-level="node"]').count(),0);
   assert.ok(await page.isVisible("#studyMap"));
  }else await page.waitForSelector('[data-tool="studyCreateGroup"]:enabled');
 }
 await holdNode("Limits",true);
 // Exercise the actual touch path, then verify the final
 // position remains stable across persistence and a chat/map round trip.
 await canvasTools();await tool("studyFit").click();
 const limitNode=page.locator(".studyBoard button").filter({hasText:"Limits"});
 const beforeMove=await limitNode.evaluate(b=>[b.worldX,b.worldY]);
 await holdNode("Limits");
 await nodeTool("studyMove");
 const pos=await limitNode.boundingBox(),px=pos.x+pos.width/2,py=pos.y+pos.height/2;
 await touch("touchStart",[{x:px,y:py}]);
 await touch("touchMove",[{x:px+36,y:py-24}]);
 await page.waitForFunction(([x,y])=>{
  const b=[...document.querySelectorAll(".studyBoard button")].find(b=>b.textContent==="Limits");
  return b.worldX>x&&b.worldY<y;
 },beforeMove);
 const duringMove=await limitNode.evaluate(b=>[b.worldX,b.worldY]);
 await touch("touchEnd");
 await page.waitForTimeout(120);
 assert.ok((await limitNode.evaluate(b=>[b.worldX,b.worldY])).every((v,i)=>Math.abs(v-duringMove[i])<2));
 await mainTools();await limitNode.tap();
 await page.waitForSelector(".wsComposer textarea:enabled");
 assert.ok(await page.locator("#wsAgentResponseToggle").evaluate(e=>e.checked));
 assert.equal(await page.locator(".wsTokenUsage").getAttribute("data-input-total"),"123");
 assert.equal(await page.locator(".wsTokenUsage").getAttribute("data-output-total"),"45");
 await page.click("#repoBrandHome");
 await page.waitForSelector("#studyMap:not([data-verifying])");
 assert.ok((await limitNode.evaluate(b=>[b.worldX,b.worldY])).every((v,i)=>Math.abs(v-duringMove[i])<2));
 for(const [name,action,next] of [["Limits","Copy with empty chat","Extra"],["Extra","Rename","Updated"]]){
  await holdNode(name);
  await nodeTool(action==="Rename"?"studyRename":"studyCopy");
  await page.waitForSelector("#repoCreateDialog[open]");
  assert.equal(await page.inputValue("#repoName"),name);
  if(action==="Rename")await blockWrites();
  await page.fill("#repoName",next);
  await page.click("#repoSubmit");
  await page.locator(".studyBoard button").filter({hasText:next}).waitFor();
  if(action==="Rename"){
   assert.equal(await page.isVisible("#repoCreateDialog"),false);
   await releaseWrites();
  }else await page.waitForSelector("#studyMap:not([aria-busy])");
 }
 await holdNode("Updated");
 await nodeTool("studyDelete");
 await page.waitForSelector("#manageDeleteDialog[open]");
 await blockWrites();
 await page.click("#manageDeleteApply");
 await assertMiniProgress("Deleting node");
 await page.waitForSelector(".studyNodePending:disabled");
 assert.equal(await page.locator("#studyMap").getAttribute("aria-busy"),"true");
 await releaseWrites();
 await page.waitForFunction(()=>document.querySelectorAll(".studyBoard button").length===2);
 // Create image as a single attachment node; no thumbnail or child chat.
 await canvasTools();await tool("studyFit").click();
 await holdNode("Calculus");
 await nodeTool("studyAttachment");
 const attachmentDialog=page.locator(".studyAttachmentDialog[open]");
 const localeCases=[
  ["zh-TW","建立附件節點","選擇文件","尚未選擇文件","取消","建立"],
  ["en","Add attachment node","Choose file","No file selected","Cancel","Create"],
  ["fr","Ajouter une pièce jointe","Choisir un fichier","Aucun fichier sélectionné","Annuler","Créer"],
  ["ja","添付ノードを作成","ファイルを選択","ファイルが選択されていません","キャンセル","作成"],
  ["es","Añadir nodo adjunto","Elegir archivo","Ningún archivo seleccionado","Cancelar","Crear"],
  ["hi","अटैचमेंट नोड जोड़ें","फ़ाइल चुनें","कोई फ़ाइल नहीं चुनी गई","रद्द करें","बनाएँ"]
 ];
 for(const [locale,title,choose,empty,cancel,create] of localeCases){
  await page.evaluate(l=>document.querySelector('#languages button[data-locale="'+l+'"]').click(),locale);
  assert.equal(await attachmentDialog.locator("h2").textContent(),title);assert.equal(await attachmentDialog.locator(".dialogHead button").count(),0);
  assert.equal(await attachmentDialog.locator(".studyFileChoose").textContent(),choose);
  assert.equal(await attachmentDialog.locator(".studyFileEmpty").textContent(),empty);
  assert.equal(await attachmentDialog.locator(".studyAttachmentActions button").first().textContent(),cancel);
  assert.equal(await attachmentDialog.locator("button[type=submit]").textContent(),create);
  assert.equal(await attachmentDialog.locator("input[type=file]").isVisible(),false);
  assert.equal(await attachmentDialog.locator("button[type=submit]").isEnabled(),false);
  assert.ok(await attachmentDialog.evaluate(d=>{
   const a=[...d.querySelectorAll(".studyAttachmentActions button")].map(b=>b.getBoundingClientRect());
   return a.length===2&&Math.abs(a[0].width-a[1].width)<1&&Math.abs(a[0].height-a[1].height)<1&&a[0].right<=a[1].left;
  }));
 }
 await page.evaluate(()=>document.querySelector('#languages button[data-locale="en"]').click());
 await attachmentDialog.locator(".studyAttachmentActions button").first().click();
 await attachmentDialog.waitFor({state:"detached"});
 await holdNode("Calculus");
 await nodeTool("studyAttachment");
 await page.locator(".studyAttachmentDialog input[type=text]").fill("sample.png");
 await page.locator(".studyAttachmentDialog input[type=file]").setInputFiles({name:"sample.png",mimeType:"image/png",buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=","base64")});
 assert.equal(await page.locator(".studyFileChoose").textContent(),"Add files");
 assert.equal(await page.locator(".studyAttachmentPreview .wsFileName").textContent(),"sample.png");
 assert.ok(await page.locator(".studyAttachmentRemove").evaluate(b=>{const r=b.getBoundingClientRect();return Math.abs(r.width-r.height)<1&&r.width>=44}));
 await page.evaluate(()=>document.querySelector('#languages button[data-locale="zh-TW"]').click());
 assert.equal(await page.locator(".studyFileChoose").textContent(),"新增文件");
 assert.equal(await page.locator(".studyAttachmentPreview .wsFileName").textContent(),"sample.png");
 await page.evaluate(()=>document.querySelector('#languages button[data-locale="en"]').click());
 await page.evaluate(()=>{
  const proto=FileSystemDirectoryHandle.prototype,original=proto.getDirectoryHandle;
  let release;const gate=new Promise(resolve=>{release=resolve});
  proto.getDirectoryHandle=async function(name,options){if(name==="study-attachments")await gate;return original.call(this,name,options)};
  window.releaseAttachment=()=>{proto.getDirectoryHandle=original;release()};
 });
 await page.locator(".studyAttachmentDialog button[type=submit]").click();
 await assertMiniProgress("Creating node");
 await page.waitForSelector(".studyNodeCreating.studyAttachment");
 await page.evaluate(()=>window.releaseAttachment());
 await page.waitForSelector("#studyMap:not([aria-busy])");
 const attachment=page.locator(".studyBoard button.studyAttachment");
 await attachment.waitFor();
 assert.ok(await attachment.evaluate(b=>{const r=b.getBoundingClientRect(),a=b.closest(".studyBoard").getBoundingClientRect();return r.left>=a.left-1&&r.right<=a.right+1&&r.top>=a.top-1&&r.bottom<=a.bottom+1}),"new attachment must be inside the viewport without manual fit");
 assert.equal(await attachment.locator("svg text").textContent(),"PNG");
 assert.equal(await attachment.locator("img").count(),0);
 assert.ok((await attachment.textContent()).includes("sample.png"));
 await canvasTools();await tool("studyFit").click();
 await holdNode("sample.png");
 await tool("studyCreateGroup").click();assert.equal(await tool("studyChild").count(),1);await tool("studyToolbarBack").click();await tool("studyFileGroup").click();
 await tool("ws_download").waitFor();await tool("ws_view").waitFor();
 // Add a second file via the node menu, then verify the actual modal and independent node name.
 await nodeTool("studyAddFiles");
 const directory=page.locator(".studyAttachmentDirectory[open]");
 await directory.getByRole("button",{name:"Add",exact:true}).waitFor();await page.waitForSelector(".studyAttachmentDirectory:not([data-activation-guard])");
 await directory.locator("input[type=file]").setInputFiles([{name:"notes.md",mimeType:"text/markdown",buffer:Buffer.from("# attachment notes")},{name:"sample-2.png",mimeType:"image/png",buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=","base64")}]);
 await directory.locator(".studyAttachmentFile").nth(2).waitFor();
 assert.equal(await directory.locator(".studyAttachmentFile").count(),3);
 const noteRow=directory.locator(".studyAttachmentFile").filter({hasText:"notes.md"}),fileMenu=directory.locator(".studyFileToolbar:visible");
 const noteBounds=await noteRow.boundingBox();await page.mouse.move(noteBounds.x+noteBounds.width/2,noteBounds.y+noteBounds.height/2);await page.mouse.down();await fileMenu.waitFor();await page.mouse.up();
 assert.equal(await fileMenu.getByRole("button",{name:"Edit",exact:true}).count(),1);
 assert.ok(await directory.evaluate(d=>{const buttons=[...d.querySelectorAll(".studyFileToolbar button")],rows=[...d.querySelectorAll(".studyAttachmentFile")].map(x=>x.getBoundingClientRect()),top=buttons[0].getBoundingClientRect().top;return buttons.every(b=>Math.abs(b.getBoundingClientRect().top-top)<1&&b.querySelector("svg").getBoundingClientRect().width<=20)&&rows.every((r,i)=>!i||r.top>=rows[i-1].bottom-1)}),"single-file toolbar must be one row, file rows must not overlap");
 await fileMenu.getByRole("button",{name:"Details",exact:true}).click();const details=page.locator(".studyAttachmentDialog[open]:has(.studyAttachmentDetails)");await details.waitFor();assert.ok((await details.innerText()).includes("notes.md"));await details.getByRole("button",{name:"Close",exact:true}).click();
 await noteRow.click({button:"right"});await fileMenu.getByRole("button",{name:"Rename",exact:true}).click();const renameFileDialog=page.locator(".studyAttachmentDialog[open]:has(input.studyAttachmentNameInput)");await renameFileDialog.locator("input").fill("updated-notes.md");await renameFileDialog.getByRole("button",{name:"Save",exact:true}).click();const updatedNote=directory.locator(".studyAttachmentFile").filter({hasText:"updated-notes.md"});await updatedNote.waitFor();
 await updatedNote.click({button:"right"});await fileMenu.getByRole("button",{name:"Edit",exact:true}).click();const editViewer=page.locator(".textViewer[open]");await editViewer.locator(".fileEditorBlock").first().waitFor();await editViewer.locator(".fileEditorBlock").first().fill("# edited attachment notes");await editViewer.locator(".fileEditorAction").click();await page.waitForFunction(()=>document.querySelector(".textViewer[open] .fileEditorAction")?.textContent==="Edit");await editViewer.locator(".mdHead button").first().click();await editViewer.waitFor({state:"hidden"});
 await updatedNote.click({button:"right"});await fileMenu.getByRole("button",{name:"Edit",exact:true}).click();await editViewer.locator(".fileEditorBlock").first().waitFor();assert.ok((await editViewer.locator(".fileEditorBlock").first().inputValue()).includes("edited attachment notes"));await editViewer.locator(".mdHead button").first().click();await editViewer.locator(".mdHead button").first().click();await editViewer.waitFor({state:"hidden"});

 await fileMenu.getByRole("button",{name:"Back",exact:true}).click();await fileMenu.waitFor({state:"hidden"});
 assert.equal(await directory.getByRole("button",{name:"Add child",exact:true}).count(),0);
 await directory.locator(".studyAttachmentFile").first().click();
 const gallery=page.locator("dialog:has(.wsStage)[open]");await gallery.waitFor();
 await gallery.getByRole("button",{name:"Next image",exact:true}).click();
 await gallery.locator(".faqCaption").filter({hasText:"sample-2.png"}).waitFor();
 await gallery.getByRole("button",{name:"Previous image",exact:true}).click();
 await gallery.locator(".faqCaption").filter({hasText:"sample.png"}).waitFor();
 await gallery.getByRole("button",{name:"Close",exact:true}).click();await gallery.waitFor({state:"hidden"});
 await directory.locator(".studyAttachmentActions:not([hidden]) button:visible").last().click();
 await directory.waitFor({state:"detached"});
 // Node click opens catalog; the same immediate event must not enter a viewer.
 await mainTools();const guard=await attachment.evaluate(b=>{b.click();const d=document.querySelector(".studyAttachmentDirectory[open]");if(!d)return false;const row=d.querySelector(".studyAttachmentFile");row.dispatchEvent(new MouseEvent("click",{bubbles:true,cancelable:true}));return d.dataset.activationGuard==="true"&&row.disabled&&!document.querySelector("dialog:has(.wsStage)[open]")});assert.ok(guard,"200ms activation guard");
 await page.waitForSelector(".studyAttachmentDirectory:not([data-activation-guard])");
 assert.equal(await directory.locator(".dialogHead button:visible").count(),0);assert.deepEqual(await directory.locator(".studyAttachmentActions:not([hidden]) button:visible").allTextContents(),["Add","Download","Remove","Close"]);
 await directory.getByRole("button",{name:"Download",exact:true}).click();await directory.getByRole("button",{name:"Select all",exact:true}).click();assert.equal(await directory.getByRole("checkbox",{checked:true}).count(),3);
 const batchDownload=page.waitForEvent("download");await directory.getByRole("button",{name:"Confirm download (3)",exact:true}).click();const archive=await batchDownload;assert.ok(archive.suggestedFilename().endsWith("（FromClusterNote）.zip"));const zip=await readFile(await archive.path());assert.equal(zip.readUInt32LE(0),0x04034b50);assert.ok(zip.includes(Buffer.from("updated-notes.md")));await directory.getByRole("button",{name:"Download",exact:true}).waitFor();
 await directory.getByRole("button",{name:"Download",exact:true}).click();await directory.getByRole("button",{name:"Select all",exact:true}).click();await directory.getByRole("button",{name:"Cancel",exact:true}).click();assert.equal(await directory.getByRole("checkbox").count(),0);
 await directory.getByRole("button",{name:"Remove",exact:true}).click();await directory.getByRole("button",{name:"Select all",exact:true}).click();assert.ok(await directory.getByRole("button",{name:"Confirm removal (3)",exact:true}).isDisabled());await directory.getByRole("button",{name:"Clear selection",exact:true}).click();await directory.getByRole("checkbox").filter({hasText:"updated-notes.md"}).click();assert.ok(await directory.getByRole("checkbox").first().locator(".studyAttachmentSelect").evaluate(e=>{const b=e.getBoundingClientRect();return Math.abs(b.width-b.height)<1&&b.width<=28.5&&e===e.parentElement.lastElementChild}));
 await directory.getByRole("button",{name:"Confirm removal (1)",exact:true}).click();await directory.getByRole("checkbox").first().waitFor({state:"detached"});assert.equal(await directory.locator(".studyAttachmentFile").count(),2);
 await directory.locator("input[type=file]").setInputFiles(Array.from({length:20},(_,i)=>({name:"extra-"+i+".txt",mimeType:"text/plain",buffer:Buffer.from("extra")})));await directory.locator(".studyAttachmentMore").waitFor();
 await page.setViewportSize({width:320,height:740});
 await page.evaluate(()=>document.querySelector('#languages button[data-locale="zh-TW"]').click());
 const footer=directory.locator(".studyAttachmentDirectoryActions:visible");
 assert.deepEqual(await footer.locator("button").allTextContents(),["新增","下載","移除","關閉"]);
 assert.ok(await footer.evaluate(f=>[...f.children].every(b=>Math.abs(b.offsetTop-f.firstElementChild.offsetTop)<1)));
 await directory.locator(".studyAttachmentFile").first().click({button:"right"});
 await fileMenu.waitFor();assert.deepEqual(await fileMenu.locator("button").allTextContents(),["返回","檢視","重新命名","詳細內容","下載"]);
 assert.ok(await directory.evaluate(d=>{const buttons=[...d.querySelectorAll(".studyFileToolbar button")],rows=[...d.querySelectorAll(".studyAttachmentFile")].map(x=>x.getBoundingClientRect());return buttons.every(b=>b.offsetTop===buttons[0].offsetTop&&b.querySelector("svg").getBoundingClientRect().width<=20)&&rows.every((r,i)=>!i||r.top>=rows[i-1].bottom-1)}),"mobile Chinese directory must not wrap or overlap");
 await fileMenu.getByRole("button",{name:"返回",exact:true}).click();await fileMenu.waitFor({state:"hidden"});
 await page.evaluate(()=>document.querySelector('#languages button[data-locale="en"]').click());
 await page.setViewportSize({width:390,height:844});
 await directory.getByRole("button",{name:"Download",exact:true}).click();await directory.getByRole("button",{name:"Select all",exact:true}).click();assert.ok(await directory.getByRole("button",{name:"Confirm download (22)",exact:true}).isEnabled());await directory.getByRole("button",{name:"Cancel",exact:true}).click();
 await directory.locator(".studyAttachmentActions:not([hidden]) button:visible").last().click();await directory.waitFor({state:"detached"});
 await page.waitForSelector(".studyAttachmentStack");
 await holdNode("sample.png");
 await nodeTool("studyChild");
 await page.waitForSelector("#repoCreateDialog[open]");
 await page.fill("#repoName","Attachment details");
 await page.click("#repoSubmit");
 const nested=page.locator(".studyBoard button").filter({hasText:"Attachment details"});
 await nested.waitFor();await page.waitForSelector("#studyMap:not([aria-busy])");
 await holdNode("Attachment details");
 await nodeTool("studyDelete");
 await page.waitForSelector("#manageDeleteDialog[open]");
 await page.click("#manageDeleteApply");
 await nested.waitFor({state:"detached"});await page.waitForSelector("#studyMap:not([aria-busy])");
 // Reopen map to prove persistence, then delete the attachment before
 // the existing navigation/latency test.
 await page.click("#repoBrandHome");
 await row.waitFor();await row.click();
 await attachment.waitFor();await page.waitForSelector("#studyMap:not([data-verifying])");await canvasTools();await tool("studyFit").click();
 await holdNode("sample.png");
 await nodeTool("studyDelete");
 await page.waitForSelector("#manageDeleteDialog[open]");
 await page.click("#manageDeleteApply");
 await attachment.waitFor({state:"detached"});
 await page.waitForSelector("#studyMap:not([aria-busy])");
 await mainTools();const times=[],returns=[];
 await page.evaluate(()=>{
  window.timings={chat:[],map:[]};
  document.addEventListener("pointerdown",event=>{
   const chat=event.target.closest(".studyBoard button");
   if(!chat&&!event.target.closest("#repoBrandHome"))return;
   const start=performance.now();
   function ready(){
    const el=document.querySelector(chat?".wsComposer textarea:enabled":"#studyMap");
    if(!el?.getClientRects().length||getComputedStyle(el).visibility==="hidden"||document.querySelector(".cnLoadingScreen[open]"))return requestAnimationFrame(ready);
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
  await page.click("#repoBrandHome");
  await page.waitForSelector("#studyMap");
  returns.push(performance.now()-backStart);
  assert.equal(await page.locator("#studyMap").count(),1);
  await page.waitForSelector("#studyMap:not([data-verifying])");
 }
 await page.waitForFunction(()=>timings.map.length===30&&timings.chat.length===30);
 returns.sort((a,b)=>a-b);
 console.log("return 30 P50/P95 ms",returns[14],returns[28]);
 console.log("first frame",await page.evaluate(()=>Object.values(timings).map(ts=>{ts.sort((a,b)=>a-b);return [ts.length,ts[14],ts[28]]})));
 times.sort((a,b)=>a-b);
 console.log("chat 30 P50/P95 ms",times[14],times[28]);

 // Returning to the shared directory uses published JSON rows, not an OPFS rebuild.
 await blockWrites();
 await page.click("#repoBrandHome");
 await row.waitFor();
 await page.getByText("General",{exact:true}).first().waitFor();
 assert.equal(await page.locator(".cnLoadingScreen[open]").count(),0);
 assert.ok(await page.evaluate(async()=>{
  const suffix="?v="+fixture.version.replaceAll(".","");
  const {storageIdentity,registeredStorageDescriptor}=await import("./storage-provider.js"+suffix);
  const {directoryPage,directoryRootMatches}=await import("./table-directory-index.js"+suffix);
  const descriptor=registeredStorageDescriptor(fixture.root);
  const identity=storageIdentity({...descriptor,rootId:JSON.stringify(["combined",descriptor.rootId])});
  const root=await directoryPage(identity,"",0,20),map=root.rows.find(x=>x.name==="Calculus");
  const children=await directoryPage(identity,map.id,0,20);
  return map.childCount===1&&children.total===1&&children.rows[0].name==="Limits"&&await directoryRootMatches(identity,new Set(root.rows.map(r=>r.id)));
 }));
 await releaseWrites(false);
 await page.click("#repoAdd");
 await page.click('button:has(span[data-t="repoAdd"])');
 await page.waitForSelector("#repoType:visible");
 await page.fill("#repoName","New map");
 await page.click("#repoType");
 await page.waitForSelector("#repoTypeMenu:visible");
 assert.ok(await page.evaluate(()=>{const a=document.querySelector("#repoType").getBoundingClientRect(),b=document.querySelector("#repoName").getBoundingClientRect();return Math.abs(a.height-b.height)<1&&Math.abs(a.top-b.top)<1}));
 await page.getByRole("menuitemradio",{name:"Map",exact:true}).click();
 assert.equal(await page.locator("#repoType").textContent(),"Map");
 assert.equal(await page.inputValue("#repoName"),"New map");
 await page.click("#repoSubmit");
 await page.getByText("New map",{exact:true}).first().waitFor();
 await row.click();
 await page.waitForSelector("#studyMap:not([data-verifying])");
 await mainTools();await tool("studyMapFiles").click();
 for(const [locale,expected] of [["zh-TW",["返回","導入","導出"]],["en",["Back","Import","Export"]],["fr",null],["ja",null],["es",null],["hi",null]]){
  await page.evaluate(l=>document.querySelector('#languages button[data-locale="'+l+'"]').click(),locale);
  await page.waitForFunction(()=>[...document.querySelectorAll(".studyTools button")].every(b=>b.textContent&&!b.textContent.startsWith("study")));
  if(expected)assert.deepEqual(await page.locator(".studyTools button span").allTextContents(),expected);
  assert.ok(await page.locator(".studyTools").evaluate(bar=>{const b=[...bar.querySelectorAll("button")];return b.every(x=>Math.abs(x.offsetTop-b[0].offsetTop)<1&&!x.disabled)}));
 }
 await page.evaluate(()=>document.querySelector('#languages button[data-locale="en"]').click());
 await page.setViewportSize({width:320,height:740});
 async function assertArchiveLayout(dialog,withProgress){
  assert.ok(await dialog.evaluate((d,withProgress)=>{
   const r=d.getBoundingClientRect(),h=d.querySelector(".dialogHead").getBoundingClientRect(),f=d.querySelector(".studyArchiveFooter").getBoundingClientRect(),buttons=[...d.querySelectorAll(".studyArchiveFooter>*")].filter(b=>!b.hidden).map(b=>b.getBoundingClientRect());
   const section=d.querySelector(withProgress?".studyArchiveProgress":".studyArchivePicker").getBoundingClientRect();
   const track=d.querySelector(".studyArchiveTrack").getBoundingClientRect();
   return r.left>=0&&r.right<=innerWidth&&d.scrollWidth<=d.clientWidth+1&&section.top-h.bottom>=16&&f.top-section.bottom>=16&&buttons.every(b=>b.width>=44&&b.height>=44&&Math.abs(b.top-buttons[0].top)<1&&b.right<=r.right)&&(buttons.length!==2||Math.abs(buttons[0].width-buttons[1].width)<=1)&&(!withProgress||track.height>=6&&track.height<=12);
  },withProgress),"archive dialogs use spacious, one-row palette layout on phones");
 }
 const mapDownload=page.waitForEvent("download");await tool("studyMapExport").click();const mapZip=await mapDownload;await page.getByRole("link",{name:"Download ZIP",exact:true}).waitFor();
 const exportDialog=page.locator(".studyArchiveDialog[open]");await exportDialog.locator('.studyArchiveProgress[data-state="complete"]').waitFor();await assertArchiveLayout(exportDialog,true);
 assert.equal(await exportDialog.locator("progress").evaluate(p=>p.value/p.max),1);
 assert.ok(mapZip.suggestedFilename().endsWith("（FromClusterNote）.zip"));
 const mapBytes=await readFile(await mapZip.path());
 await page.locator(".studyAttachmentDialog[open]").getByRole("button",{name:"Close",exact:true}).click();
 await tool("studyToolbarBack").click();await page.click("#repoBrandHome");
 await page.getByText("New map",{exact:true}).first().click();await page.waitForSelector("#studyMap:not([data-verifying])");
 await tool("studyMapFiles").click();await tool("studyMapImport").click();
 const importDialog=page.locator(".studyArchiveDialog[open]");
 await assertArchiveLayout(importDialog,false);
 assert.ok(await importDialog.getByRole("button",{name:"Import",exact:true}).isDisabled());
 assert.equal(await importDialog.locator("input[type=file]").isVisible(),false);
 await page.evaluate(()=>document.querySelector('#languages button[data-locale="zh-TW"]').click());
 assert.equal(await importDialog.locator(".studyArchiveChoose").textContent(),"選擇文件");
 assert.equal(await importDialog.locator(".studyArchiveFilename").textContent(),"尚未選擇文件");
 await importDialog.locator("input[type=file]").setInputFiles({name:"map.zip",mimeType:"application/zip",buffer:mapBytes});
 assert.ok((await importDialog.locator(".studyArchiveFilename").textContent()).startsWith("map.zip · "));
 await page.evaluate(()=>document.querySelector('#languages button[data-locale="en"]').click());
 assert.ok(await importDialog.getByRole("button",{name:"Import",exact:true}).isEnabled());
 await importDialog.getByRole("button",{name:"Import",exact:true}).click();
 await page.getByText("ZIP restored as a subtree of the current root.",{exact:true}).waitFor();
 await assertArchiveLayout(importDialog,true);assert.equal(await importDialog.locator("progress").evaluate(p=>p.value/p.max),1);
 await page.locator(".studyAttachmentDialog[open]").getByRole("button",{name:"Close",exact:true}).click();
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.locator(".studyBoard [data-root]").count(),1);
 assert.equal(await page.locator(".studyBoard [data-node]").filter({hasText:"Calculus"}).count(),1);
 assert.ok(await page.evaluate(async()=>{
  const version="?v="+fixture.version.replaceAll(".","");
  const {studyRoot,studyStore}=await import("./study-store.js"+version);
  const {listRepositories}=await import("./repositories.js"+version);
  const r=await studyRoot(fixture.root,"fixture"),all=await listRepositories(r,"fixture"),dst=all.find(x=>x.name==="New map");
  const s=await studyStore(r,"fixture",dst,()=>true),n=s.graph.nodes.find(n=>s.rows.get(n.id)?.name==="Calculus");
  return all.length===2&&n.parent===dst.id&&s.graph.nodes.some(x=>x.parent===n.id&&s.rows.get(x.id)?.name==="Limits");
 }));
 await mainTools();
 await page.click("#repoAgent");
 await page.click('[data-feature="studyHome"]');
 await page.getByText("General",{exact:true}).first().waitFor();
 const report=await page.evaluate(async()=>{
  const suffix="?v="+fixture.version.replaceAll(".","");
  const {mountMap}=await import("./study-map.js"+suffix);
  const {reconcile}=await import("./study-model.js"+suffix);
  const reports=[];
  {
   const rows=new Map([["root",{id:"root",name:"Root"}],["child",{id:"child",name:"Child"}]]);
   let graph=reconcile([...rows.values()],{}),releaseCommit,rejectCommit,failures=0;
   const store={key:"drag-regression",rows,get graph(){return graph},commit:next=>new Promise((resolve,reject)=>{
    releaseCommit=()=>{graph=next;resolve()};rejectCommit=reject;
   })};
   localStorage.setItem("study.view."+store.key,JSON.stringify({s:.75,x:195,y:240,grid:true,curve:true}));
   const map=mountMap({store,t:fixture.t,record:()=>{},fail:()=>failures++,active:()=>true});
   const board=document.querySelector(".studyBoard"),node=board.querySelector('[data-node="child"]');
   board.setPointerCapture=()=>{};
   const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve));
   const verify=(ok,message)=>{if(!ok)throw Error(message)};
   const original=()=>{const n=graph.nodes.find(n=>n.id==="child");return [n.x,n.y]};
   const rendered=()=>[node.worldX,node.worldY];
   const same=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<.001);
   const arm=async()=>{
    node.onkeydown({key:"ContextMenu",preventDefault(){}});
    await new Promise(r=>setTimeout(r,250));
    document.querySelector('[data-tool="studyStructureGroup"]').click();document.querySelector('[data-tool="studyMove"]').click();
    await tick();
   };
   const event=(x,y)=>({button:0,target:node,pointerId:1,clientX:x,clientY:y});
   const drag=async()=>{
    await arm();
    const b=node.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;
    board.onpointerdown(event(x,y));
    board.onpointermove(event(x+30,y-15));
    await tick();
    return {x,y};
   };
   const base=original(),{x,y}=await drag();
   verify(!same(rendered(),base)&&same(original(),base),"drag must not mutate graph");
   board.onpointerup(event(x+42,y-20));
   await tick();
   const pending=rendered(),zoom=Number(document.querySelector(".studyLayer").style.transform.split("scale(")[1].split(")")[0]);
   verify(same(pending,[base[0]+42/zoom,base[1]-20/zoom]),"pointerup must use final coordinates");
   await tick();
   verify(same(rendered(),pending)&&same(original(),base),"pending commit must not snap back");
   releaseCommit();await tick();await tick();
   verify(same(original(),pending)&&same(rendered(),pending),"commit must preserve rendered position");
   const stable=original(),next=await drag();
   board.onpointercancel(event(next.x+30,next.y-15));await tick();
   verify(same(original(),stable)&&same(rendered(),stable),"cancel must restore committed position");
   const failed=await drag();
   board.onpointerup(event(failed.x+30,failed.y-15));await tick();
   rejectCommit(Error("fixture storage error"));await tick();await tick();
   verify(failures===1&&same(original(),stable)&&same(rendered(),stable),"failed save must restore committed position");
   map.destroy();localStorage.removeItem("study.view."+store.key);
   let submit,remove,rejectSave;
   const failWrite=()=>new Promise((_,reject)=>{rejectSave=reject});
   const rollback=mountMap({store:{...store,rename:failWrite,remove:failWrite},t:fixture.t,record:()=>{},active:()=>true,
    editNode:request=>{submit=request.submit},deleteNode:(_row,_count,action)=>{remove=action},allowDelete:()=>true});
   const child=()=>document.querySelector('[data-node="child"]');
   async function choose(key){
    child().onkeydown({key:"ContextMenu",preventDefault(){}});
    await new Promise(r=>setTimeout(r,250));
    document.querySelector('[data-tool="studyManageGroup"]').click();document.querySelector('[data-tool="'+key+'"]').click();
   }
   await choose("studyRename");
   const rename=submit({name:"Preview"}).catch(()=>false);
   await tick();verify(child().textContent==="Preview"&&rows.get("child").name==="Child","rename pending");
   rejectSave(Error("failed"));await rename;await tick();
   verify(child().textContent==="Child","rename rollback");
   await choose("studyDelete");
   const deletion=remove();await tick();verify(child()?.disabled&&child().classList.contains("studyNodePending"),"delete pending");
   rejectSave(Error("failed"));await deletion;await tick();
   verify(child().textContent==="Child","delete rollback");
   verify(document.querySelector(".studyNodeProgress").dataset.state==="failed"&&!child().disabled,"delete failure restores node and shows notice");
   rollback.destroy();
  }
  {
   const rows=new Map([["archive-root",{id:"archive-root",name:"Archive root"}]]),graph=reconcile([...rows.values()],{});
   let emitProgress,rejectExport;
   const map=mountMap({store:{key:"archive-progress",rows,graph,exportArchive:({progress})=>new Promise((_,reject)=>{emitProgress=progress;rejectExport=reject})},t:fixture.t,record:()=>{},active:()=>true});
   const verify=(ok,msg)=>{if(!ok)throw Error(msg)};
   document.querySelector('[data-tool="studyMapFiles"]').click();document.querySelector('[data-tool="studyMapExport"]').click();
   const dialog=document.querySelector(".studyArchiveDialog[open]"),panel=dialog.querySelector(".studyArchiveProgress"),bar=panel.querySelector("progress"),close=dialog.querySelector("button");
   verify(!bar.hasAttribute("value")&&!close.disabled,"unknown stage must be indeterminate and cancellation available");
   emitProgress(1,3);verify(panel.dataset.state==="processing"&&bar.value===1&&bar.max===3,"node progress reflects actual work");
   emitProgress(3,3);verify(panel.dataset.state==="finalizing"&&!bar.hasAttribute("value"),"last node is not archive completion");
   rejectExport(Error("fixture failure"));await new Promise(r=>setTimeout(r,0));verify(panel.dataset.state==="failed"&&!close.disabled&&panel.querySelector(".studyArchiveTrack").hidden,"failed archive must show error and permit close");
   close.click();map.destroy();
  }
  for(const count of [100,1000]){
   const rows=new Map(Array.from({length:count},(_,i)=>[String(i),{id:String(i),name:"Node "+i}]));
   const graph=reconcile([...rows.values()],{});
   graph.nodes.forEach((n,i)=>{n.x=(i%32)*158;n.y=Math.floor(i/32)*100});
   const map=mountMap({store:{key:"bench"+count,graph,rows},t:fixture.t,record:(kind,event,data)=>{if(event==="learning.map.gesture.end")reports.push(data)},active:()=>true});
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
 console.log("MAP",report);
 // A resize may cancel an initial wheel gesture before two frames are rendered.
 // Require a real positive FPS sample for BOTH graph sizes, and ensure
 // unsampled gestures never claim a measured frame rate.
 for(const count of [100,1000])assert.ok(report.some(r=>r.totalNodeCount===count&&r.frameSampleCount>0&&Number.isFinite(r.fps)&&r.fps>0),"missing measured FPS for "+count);
 assert.ok(report.every(r=>r.frameSampleCount===0?r.fps===undefined:r.fps>0));
 await page.close();
 page=await browser.newPage({viewport:{width:360,height:740}});
 page.setDefaultTimeout(4500);
 page.on("pageerror",e=>errors.push(e.message));
 await serve();
 await start(false);
 await page.evaluate(async()=>{
  if(!document.body.innerText.includes("Calculus"))throw Error("public MAP missing");
  fixture.agentStorage.closeMenu();
  const {selectedAgentRepo}=await import("./plugin-repository-picker.js?v="+fixture.version.replaceAll(".",""));
  window.bound=()=>selectedAgentRepo({user:{sub:"fixture"},localRoot:fixture.root});
 });
 await page.getByText("General",{exact:true}).first().click();
 await page.waitForSelector(".wsComposer textarea:enabled");
 await page.evaluate(()=>fixture.agentStorage.aiConfig.open());
 await page.click(".pluginMcpChoice:not(#aiAgentProfile)");
 await page.click(".studyPair button:first-child");
 assert.equal(await page.evaluate(()=>window.bound()),null);
 await page.click(".pluginMcpChoice:not(#aiAgentProfile)");
 await page.click(".studyPair button:last-child");
 await page.waitForSelector(".pluginRepoConfiguration");
 assert.deepEqual(await page.evaluate(()=>window.bound().names),["General"]);
 await page.evaluate(()=>document.querySelector("#aiAgentConfigDialog").close());
 await page.waitForTimeout(60);
 await page.evaluate(()=>fixture.agentStorage.aiConfig.open());
 await page.click(".pluginMcpChoice:not(#aiAgentProfile)");
 await page.waitForSelector(".pluginRepoConfiguration");
 assert.equal(await page.locator(".studyPair").isVisible(),false);
 // The real repository controller drives the same map/chat routes inside a real workspace dock.
 await page.evaluate(()=>document.querySelector("#aiAgentConfigDialog").close());
 await page.setViewportSize({width:1280,height:800});
 await page.evaluate(async()=>{
  fixture.repoUI.goRoot();
  const suffix="?v="+fixture.version.replaceAll(".","");
  const {createWorkspace}=await import("./agent-workspace/index.js"+suffix),{CORE}=await import("./linkcore.js"+suffix);
  localStorage.setItem(CORE.agentAPI.workspaceUI.chatDock.storageKey,"true");
  const glyph=()=>{const n=document.createElement("span");n.innerHTML='<svg viewBox="0 0 24 24"><path d="M3 3h18v18H3z" fill="none" stroke="currentColor"/></svg>';return n};
  window.testWorkspace=createWorkspace({t:fixture.t,record:fixture.record,context:()=>({user:{sub:"fixture"},storageRoot:fixture.root,pathScope:{id:"root"}}),paired:()=>true,restore:async()=>{},request:async method=>method==="local.status"?{authorized:true,deviceId:"fixture",workspaceCapabilities:[],roots:[]}:method==="root.list"?{roots:[]}:{},configure:()=>{},permissions:()=>{},closeMenus:()=>{},glyph,chatNavigation:{home:()=>fixture.repoUI.goRoot(),back:()=>fixture.repoUI.back()}});
  fixture.agentStorage.workspaceRoute=()=>window.testWorkspace.route();
  await window.testWorkspace.open();
 });
 await page.locator(".awChatScroll #home").waitFor();
 await blockWrites();
 await page.getByText("Calculus",{exact:true}).first().click();
 const loading=page.locator(".awChatDock>.studyLoading[data-scope=dock][open]");await loading.waitFor();
 assert.ok(await loading.evaluate(d=>{const r=d.getBoundingClientRect(),dock=d.parentElement.getBoundingClientRect();return !d.matches(":modal")&&Math.abs(r.left-dock.left)<=1&&Math.abs(r.top-dock.top)<=1&&Math.abs(r.right-dock.right)<=1&&Math.abs(r.bottom-dock.bottom)<=1&&d.parentElement.querySelector(".awChatHead").inert&&d.parentElement.querySelector(".awChatScroll").inert&&d.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))}));
 assert.equal(await page.locator("body>.cnLoadingScreen[open]").count(),0);
 assert.ok(await page.evaluate(()=>[".awExplorer",".awMain"].every(selector=>{const e=document.querySelector(selector);return getComputedStyle(e).visibility==="visible"&&!e.closest("[inert]")})));
 // Real editor/explorer interactions must still receive input while the storage lock is held.
 await page.getByRole("button",{name:"Hide Explorer",exact:true}).click();
 assert.equal(await page.locator(".awExplorer").isVisible(),false);
 await page.getByRole("button",{name:"Show Explorer",exact:true}).click();
 assert.ok(await page.locator(".awExplorer").isVisible());
 await releaseWrites(false);
 await page.locator(".awChatScroll #studyMap:not([data-verifying])").waitFor();
 await page.waitForSelector(".studyLoading",{state:"detached"});
 assert.ok(await page.locator(".awMain").isVisible());
 assert.ok(await page.evaluate(()=>{const b=document.querySelector(".studyBoard").getBoundingClientRect(),nodes=[...document.querySelectorAll(".studyBoard [data-node]")];return nodes.length>=1&&nodes.every(n=>{const r=n.getBoundingClientRect(),s=getComputedStyle(n);return r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1&&s.borderTopStyle==="solid"&&parseFloat(s.borderTopWidth)>=1})}));
 await page.locator(".awChatScroll #studyMap [data-root]").click();
 await page.locator(".awChatScroll .wsComposer textarea:enabled").waitFor();
 assert.ok(await page.evaluate(()=>!document.querySelector(".awChatScroll").inert&&!document.querySelector(".awChatHead").inert));
 await page.locator(".awChatHead [data-aw-label=chatHome]").click();
 await page.locator(".awChatScroll #studyMap:not([data-verifying])").waitFor();
 assert.ok(await page.evaluate(()=>window.testWorkspace.opened()));
 await page.locator(".awChatHead [data-aw-label=chatHome]").click();
 await page.locator(".awChatScroll #home").waitFor();
 assert.equal(await page.locator("#studyMap").count(),0);
 await page.getByText("General",{exact:true}).first().waitFor();
 await page.evaluate(()=>window.testWorkspace.clear());
 await page.getByText("Calculus",{exact:true}).first().waitFor();
 // Move a legacy Map into a Chat using the actual two-step table UI; then
 // create another Map there and open it through its persisted type.
 await page.evaluate(()=>fixture.repoUI.enterManage("move"));
 await page.locator("#repoTableDirectory .repoMoveModes button").last().click();
 await page.locator('#repoTableDirectory input[type="radio"][aria-label="General"]').check();
 await page.locator('#repoTableDirectory input[type="checkbox"][aria-label="Calculus"]').check();
 assert.equal(await page.locator('#repoTableDirectory input[type="checkbox"][aria-label="General"]').isDisabled(),true);
 await page.locator("#repoTableDirectory .repoTableManageLine").first().locator("button").click();
 await page.locator(".repoRelocateDialog[open] .repoRelocateConfirm").click();
 await page.waitForFunction(()=>document.querySelector(".repoRelocateDialog h2")?.textContent===fixture.t("moveDone"));
 await page.locator(".repoRelocateDialog .repoActions button").first().click();
 await page.locator("#repoTableDirectory .repoTableRow").filter({hasText:"General"}).locator(".repoTableExpand").click();
 await page.locator('#repoTableDirectory .repoTableRow[data-map="true"]').getByRole("button",{name:"Calculus",exact:true}).waitFor();
 await page.evaluate(()=>fixture.repoUI.openCreate());
 await page.waitForSelector("#repoType:visible");
 await page.fill("#repoName","Nested Map");
 await page.click("#repoType");
 await page.locator('#repoTypeMenu [data-value="Map"]').click();
 await page.click("#repoSubmit");
 await page.locator("#repoCreateDialog").waitFor({state:"hidden"});
 await page.locator('#repoTableDirectory .repoTableRow[data-map="true"]').getByRole("button",{name:"Nested Map",exact:true}).click();
 await page.waitForSelector("#studyMap:not([data-verifying])");
 // Reload scenario: ordinary storage activation fails, explicit repair
 // reopens the exact same root without erasing either conflicting copy.
 await page.close();
 page=await browser.newPage({viewport:{width:320,height:740},hasTouch:true});
 page.setDefaultTimeout(10000);page.on("pageerror",e=>errors.push(e.message));
 await serve();await start(false);
 await page.evaluate(()=>window.simulateLocalMoveFailure());
 await page.evaluate(()=>document.querySelector('#languages button[data-locale="zh-TW"]').click());
 const repair=page.locator("#storageRepair");await repair.waitFor();
 assert.equal(await repair.locator("h2").textContent(),"儲存庫修復");
 assert.equal(await page.locator("#status").textContent(),"");
 assert.ok(await repair.evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().right<=innerWidth));
 // Simulate the Android provider rejecting recursive deletion and a temporary
 // permission failure during individual cleanup. Diagnostics must be bounded.
 await page.evaluate(()=>{
  const original=FileSystemDirectoryHandle.prototype.removeEntry;
  window.denyRepairFile=true;window.recursiveRepairCalls=0;
  FileSystemDirectoryHandle.prototype.removeEntry=function(name,options){
   if(options?.recursive){window.recursiveRepairCalls++;throw new DOMException("recursive unsupported","InvalidModificationError")}
   if(window.denyRepairFile&&name==="payload.bin")throw new DOMException("private filename and path","NotAllowedError");
   return original.call(this,name,options);
  };
 });
 await repair.getByRole("button",{name:"開始安全修復",exact:true}).click();
 await repair.locator("#storageRepairDiagnostic").waitFor();
 assert.equal(await repair.locator("#storageRepairCode").textContent(),"cleanup_target / NotAllowedError");
 assert.ok(!(await repair.innerText()).includes("private filename"));
 await page.evaluate(()=>window.denyRepairFile=false);
 await repair.getByRole("button",{name:"開始安全修復",exact:true}).click();
 await page.waitForFunction(()=>document.body.dataset.page==="home"&&fixture.repoUI.loaded);
 assert.equal(await page.evaluate(()=>window.recursiveRepairCalls),0);
 assert.ok(await page.evaluate(()=>window.verifyLocalRepair()));
 await repair.waitFor({state:"hidden"});
 assert.deepEqual(errors,[]);
 console.log("Study workflow passed");
} catch(e){console.error(await page.evaluate(()=>({body:document.body.innerText.slice(0,420),page:document.body.dataset.page,study:document.body.dataset.study})));throw e}
finally{await browser.close()}

