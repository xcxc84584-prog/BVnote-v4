import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CORE} from "../linkcore.js";
import {createCloudSelection} from "../cloud-storage-selection.js";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("initial setup exposes local and member Neon; settings export without import",()=>{
 const html=read("index.html"),app=read("app.js"),css=read("style.css");
 const setup=html.match(/<section id="setup"[\s\S]*?<\/section>/)?.[0],settings=html.match(/<dialog id="repositoryDialog"[\s\S]*?<\/dialog>/)?.[0];
 assert.ok(setup&&settings);
 for(const id of ["choose","restore"])assert.match(setup,new RegExp('id="'+id+'" class="storageChoice"><svg'));
 for(const id of ["repositoryChoose","repositoryRestore"])assert.match(settings,new RegExp('id="'+id+'" class="storageChoice"><svg'));
 assert.match(setup,/id="chooseCloud" class="storageChoice" disabled/);
 assert.match(settings,/id="repositoryCloud" class="storageChoice" disabled/);
 assert.match(setup,/class="setupActions storageChoices"/);
 assert.match(settings,/class="repositoryPathActions"/);
 assert.doesNotMatch(setup,/repository(?:Export|Import|ZipPicker|ZipProgress|ZipTask|ZipBackground|ZipCancel|ZipResume)|repositoryPathActions/);
 for(const id of ["repositoryExport"])assert.match(settings,new RegExp('id="'+id+'" class="storageChoice" disabled><svg'));
 assert.doesNotMatch(settings,/id="repository(?:ZipPicker|Import)"/);
 assert.ok(["repositoryChoose","repositoryCloud","repositoryExport","repositoryRestore"].every((id,i,a)=>i===0||settings.indexOf(a[i-1])<settings.indexOf(id)));
 assert.match(settings,/class="repositoryZipTaskActions"><button type="button" id="repositoryZipBackground"[^>]*><\/button><button type="button" id="repositoryZipCancel"/);
 assert.match(settings,/id="repositoryZipProgress" aria-labelledby="repositoryZipPhase"/);
 assert.match(html,/id="repositoryZipResume" hidden/);
 assert.match(css,/#repositoryDialog \.repositoryZipTaskActions\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(app,/job\.controller\.abort\(\)/);
 assert.match(css,/\.storageChoices\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(css,/\[hidden\]\{display:none!important\}/);
 assert.match(css,/#repositoryDialog \.repositoryPathActions\{display:grid/);
 assert.match(app,/const storageButtons=\["choose","chooseCloud","restore","repositoryChoose","repositoryCloud","repositoryRestore","repositoryExport"\]/);
 assert.match(app,/detectedBrowser.reason==="storage"/);
});

test("all six locales provide storage choice words",()=>{const source=read("language.js"),words=JSON.parse(source.match(/const storageChoiceWords=(\{[^\n]+\});/)[1]);const zip=JSON.parse(source.match(/const repositoryPathWords=(\{[^\n]+\});/)[1]);const tasks=JSON.parse(source.match(/const repositoryTaskWords=(\{[^\n]+\});/)[1]);const errors=JSON.parse(source.match(/const repositoryZipErrorWords=(\{[^\n]+\});/)[1]);for(const locale of CORE.languages){assert.equal(errors[locale].length,13);assert.ok(errors[locale].every(word=>typeof word==="string"&&word.trim()));assert.equal(tasks[locale].length,22);assert.ok(tasks[locale].every(word=>typeof word==="string"&&word.trim()));assert.equal(words[locale].length,6);assert.equal(zip[locale].length,11);assert.ok(zip[locale].every(word=>typeof word==="string"&&word.trim()))}});
test("cloud selection authorizes only on reauthorization and consumes owner-bound return",async()=>{const values=new Map(),storage=()=>({setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k),removeItem:k=>values.delete(k)});let redirected;const c=createCloudSelection({credential:async()=>({token:"secret"}),record:()=>{},storage,redirect:u=>redirected=u,fetcher:async url=>url.endsWith(CORE.agentStorage.verifyPath)?Response.json({error:"reauthorize"},{status:409}):Response.json({url:CORE.agentStorage.authorizeUrl})});assert.equal(await c.open("owner",{authorize:true}),null);assert.ok(redirected);const result=c.resume("owner","https://example.test/?driveSetup=ok");assert.equal(result.ok,true);assert.equal(c.resume("owner","https://example.test/?driveSetup=ok"),null)});

test("Neon direct entry is enabled while legacy restoration remains available",()=>{const app=read("app.js"),agent=read("agent-storage-ui.js");assert.match(app,/\$\("chooseCloud"\)\.onclick=selectNeon/);assert.match(app,/\$\("repositoryCloud"\)\.onclick=selectNeon/);assert.match(app,/async function activateNeon\(/);assert.match(app,/async function activateCloud\(/);assert.match(app,/await activateNeon\(lastCloud.rootId\);else await activateCloud\(false,lastCloud.rootId\)/);assert.match(app,/showCloudApplication\(\)/);assert.match(agent,/openRepositoryApplication\(onApprove\)/);assert.match(agent,/repositoryApplication\?repositoryApplication\(\):run\("connect",false\)/)});

test("OAuth return retains safe diagnostic and avoids repeat verification",async()=>{const values=new Map(),storage=()=>({setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k),removeItem:k=>values.delete(k)});const c=createCloudSelection({credential:async()=>({token:"secret"}),record:()=>{},storage,redirect:()=>{},fetcher:async()=>Response.json({url:CORE.agentStorage.authorizeUrl})});await c.startAuthorization("u");assert.equal(c.resume("u","https://example.test/?driveSetup=failed&driveDiagnostic=FOLDER-http_403-abcd").diagnostic,"FOLDER-http_403-abcd");assert.equal(CORE.storageProvider.layout.height,60)});

test("mirror verification failure never starts a second OAuth consent",async()=>{const calls=[];const c=createCloudSelection({credential:async()=>({token:"token"}),record:()=>{},redirect:()=>{throw Error("unexpected redirect")},fetcher:async (url,opts)=>{calls.push([url,JSON.parse(opts.body)]);return Response.json({error:"reauthorize"},{status:409})}});await assert.rejects(c.open("owner",{authorize:false,reuseRoot:true,chainId:crypto.randomUUID()}),/reauthorize/);assert.deepEqual(calls,[[CORE.apiOrigin+CORE.agentStorage.verifyPath,{scope:CORE.storageProvider.cloud.bindingScope,reuseRoot:true}]])});
