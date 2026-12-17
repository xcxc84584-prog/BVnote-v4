import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,extname,sep} from "node:path";
import {chromium} from "playwright";
const root=fileURLToPath(new URL("../",import.meta.url));
const server=createServer(async(req,res)=>{try{const p=resolve(root,"."+decodeURIComponent(new URL(req.url,"http://localhost").pathname));if(!p.startsWith(root.endsWith(sep)?root:root+sep))throw Error("invalid");res.writeHead(200,{"Content-Type":{".html":"text/html",".css":"text/css",".svg":"image/svg+xml",".js":"text/javascript"}[extname(p)]||"application/octet-stream"});res.end(await readFile(p))}catch{res.end()}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on("pageerror",e=>errors.push(e.message));await page.route("https://accounts.google.com/**",r=>r.abort());
 let calls=0,expired=false;const feedback=[];
 const gen=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
 const result=n=>({slot:1,generation:gen(n),name:"visitor(1)",sub:"visitor:"+gen(n),expiresAt:Date.now()+604800000,token:"test-"+n});
 await page.route("https://cluster-note-api.xcxc84584.workers.dev/**",async r=>{let status=200,body={ok:true};const path=new URL(r.request().url()).pathname,auth=r.request().headers().authorization;
 if(path==="/auth/visitor"){calls++;if(expired&&auth){status=401;body={error:"visitor_expired"}}else body=result(expired?2:1)}
 else if(path==="/visitor/status"){if(expired&&auth==="Bearer test-1"){status=401;body={error:"visitor_expired"}}else body={ok:true,expiresAt:Date.now()+604800000}}
 else if(path==="/user/feedback"){feedback.push({auth,payload:r.request().postDataJSON()});if(feedback.length===1){status=429;body={error:"rate_limit"}}else body={ok:true}}
 else if(path==="/user/logs")body={accepted:(r.request().postDataJSON()?.events??[]).map(e=>e.id)};
 await r.fulfill({status,json:body,headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"Authorization,Content-Type","Access-Control-Allow-Methods":"GET,POST,OPTIONS"}});
 });
 await page.goto("http://127.0.0.1:"+server.address().port+"/index.html");
 // Palette tokens must apply identically to both login buttons, including custom/dark colors.
 const themeResults=await page.evaluate(async()=>{const {applyPalette}=await import("/palette.js?v=0156"),{CORE}=await import("/linkcore.js?v=0156");const a=document.getElementById("signin"),b=document.getElementById("visitorSignin"),style=e=>{const s=getComputedStyle(e);return [s.backgroundColor,s.color,s.borderColor]};const colors=[];for(const [id,bg] of CORE.palette.presets){applyPalette(bg.slice(1).match(/../g).map(x=>parseInt(x,16)),id);colors.push([style(a),style(b)])}applyPalette([242,236,203]);colors.push([style(a),style(b)]);applyPalette([45,28,67]);colors.push([style(a),style(b)]);return colors});
 for(const [google,visitor] of themeResults)assert.deepEqual(google,visitor);
 assert.equal(await page.locator("#visitorSignin svg[aria-hidden=true]").count(),1);
 assert.ok(await page.locator("#visitorSignin span[data-t=visitorSignin]").innerText());
 assert.equal(await page.locator("#visitorSignin svg").evaluate(e=>getComputedStyle(e).stroke),await page.locator("#visitorSignin").evaluate(e=>getComputedStyle(e).color));
 await page.locator("#visitorSignin").click();await page.locator("#visitorCancel").click();assert.equal(calls,0);
 await page.locator("#visitorSignin").click();await page.locator("#visitorConfirm").click();await page.locator('body[data-page="home"]').waitFor({timeout:15000});assert.equal(calls,1);
 await page.locator("#settings").click();
 await page.locator("#feedback").click();await page.locator("#feedbackDialog[open]").waitFor();
 await page.locator('#feedbackStars button[data-rating="4"]').click();await page.locator("#feedbackSubject").fill("Visitor feedback");await page.locator("#feedbackContent").fill("Mobile smoke test");await page.locator("#feedbackSend").click();
 await page.waitForFunction(()=>document.getElementById("feedbackStatus").textContent.length>0&&!document.getElementById("feedbackSend").disabled);
 assert.equal(await page.locator("#feedbackDialog").evaluate(e=>e.open),true);assert.equal(await page.locator("#feedbackSubject").inputValue(),"Visitor feedback");
 await page.locator("#feedbackSend").click();await page.locator("#feedbackDialog").waitFor({state:"hidden"});
 assert.equal(feedback.length,2);assert.deepEqual(feedback[0],feedback[1]);assert.equal(feedback[0].auth,"Bearer test-1");assert.equal(feedback[0].payload.rating,4);assert.equal(feedback[0].payload.subject,"Visitor feedback");assert.equal(feedback[0].payload.content,"Mobile smoke test");
 const getRepo=name=>page.getByRole("button",{name,exact:true});
 const makeRepo=async name=>{await page.locator("#repoAdd").click();await page.locator("#repoMenuCreate").click();await page.locator("#repoName").fill(name);await page.locator("#repoSubmit").click();await getRepo(name).waitFor()};
 const physicallyRemove=async name=>page.evaluate(async name=>{const {readVisitor,visitorRoot}=await import("/visitor-session.js?v=0156"),{CORE}=await import("/linkcore.js?v=0156");const root=await visitorRoot(readVisitor()),base=await root.getDirectoryHandle(CORE.repositories.directory);for await(const [id,dir] of base.entries()){if(dir.kind!=="directory"||!id.startsWith("repo_"))continue;const m=JSON.parse(await (await (await dir.getFileHandle(CORE.repositories.manifest)).getFile()).text());if(m.name===name){await base.removeEntry(id,{recursive:true});return id}}throw Error("fixture repository missing")},name);
 await makeRepo("Delete normally");await makeRepo("Missing while open");await makeRepo("Missing before login");await makeRepo("Keep intact");
 await page.locator("#repoAdd").click();await page.locator("#repoMenuDelete").click();await page.getByRole("checkbox",{name:"Delete normally",exact:true}).check();await page.locator(".repoTableManage .menuDanger").click();await page.locator(".repoTableDeleteDialog .menuDanger").click();await page.getByRole("checkbox",{name:"Delete normally",exact:true}).waitFor({state:"hidden"});await page.locator(".repoTableManage button").first().click();
 await getRepo("Keep intact").waitFor();assert.equal(await getRepo("Delete normally").count(),0);
 await getRepo("Missing while open").click();await page.locator('body[data-page="workspace"]').waitFor();await page.waitForFunction(()=>!document.getElementById("workspace").inert&&document.getElementById("workspace").textContent.includes("Missing while open"));await page.locator("#repoBrandHome").click();await page.locator('body[data-page="home"]').waitFor();
 await physicallyRemove("Missing while open");await getRepo("Missing while open").click();await getRepo("Missing while open").waitFor({state:"hidden"});await getRepo("Keep intact").waitFor();assert.equal(await page.locator("body").getAttribute("data-page"),"home");
 await physicallyRemove("Missing before login");
 const marker=await page.evaluate(async()=>{const {readVisitor,visitorRoot}=await import("/visitor-session.js?v=0156");const r=await visitorRoot(readVisitor());const f=await r.getFileHandle("test-marker",{create:true});const w=await f.createWritable();await w.write("old");await w.close();return r.name});assert.equal(marker,gen(1));
 await page.reload();await page.locator("#visitorSignin").click();await page.locator("#visitorConfirm").click();await page.locator('body[data-page="home"]').waitFor();assert.equal(calls,2);await getRepo("Keep intact").waitFor();assert.equal(await getRepo("Missing before login").count(),0);assert.equal(await getRepo("Delete normally").count(),0);assert.equal(await getRepo("Missing while open").count(),0);
 expired=true;await page.reload();await page.locator("#visitorSignin").click();await page.locator("#visitorConfirm").click();await page.locator('body[data-page="home"]').waitFor();
 const state=await page.evaluate(async()=>{const {readVisitor}=await import("/visitor-session.js?v=0156");const p=await (await navigator.storage.getDirectory()).getDirectoryHandle("cluster-note-visitors");const names=[];for await(const n of p.keys())names.push(n);return {names,sub:readVisitor().sub,repository:document.getElementById("repository").hidden}});assert.deepEqual(state.names,[gen(2)]);assert.equal(state.sub,"visitor:"+gen(2));assert.equal(state.repository,true);assert.deepEqual(errors,[]);console.log("visitor mobile browser smoke passed");
}finally{await browser.close();await new Promise(r=>server.close(r))}

// Run the repository navigation regression under the existing browser CI job.
await import("./repository-opening-browser-smoke.mjs");
