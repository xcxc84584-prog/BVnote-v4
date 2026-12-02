import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CORE} from "../linkcore.js";
import {createCloudSelection} from "../cloud-storage-selection.js";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("three icon choices appear in setup and settings without changing repository creation",()=>{const html=read("index.html");for(const id of ["choose","chooseCloud","restore","repositoryChoose","repositoryCloud","repositoryRestore"])assert.match(html,new RegExp('id="'+id+'" class="storageChoice"><svg'));assert.match(read("style.css"),/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);assert.match(read("app.js"),/detectedBrowser.reason==="storage"/)});
test("all six locales provide storage choice words",()=>{const source=read("language.js"),words=JSON.parse(source.match(/const storageChoiceWords=(\{[^\n]+\});/)[1]);for(const locale of CORE.languages)assert.equal(words[locale].length,6)});
test("cloud selection authorizes only on reauthorization and consumes owner-bound return",async()=>{const values=new Map(),storage=()=>({setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k),removeItem:k=>values.delete(k)});let redirected;const c=createCloudSelection({credential:async()=>({token:"secret"}),record:()=>{},storage,redirect:u=>redirected=u,fetcher:async url=>url.endsWith(CORE.agentStorage.verifyPath)?Response.json({error:"reauthorize"},{status:409}):Response.json({url:CORE.agentStorage.authorizeUrl})});assert.equal(await c.open("owner",{authorize:true}),null);assert.ok(redirected);const result=c.resume("owner","https://example.test/?driveSetup=ok");assert.equal(result.ok,true);assert.equal(c.resume("owner","https://example.test/?driveSetup=ok"),null)});

test("initial cloud choice opens existing application UI before authorization",()=>{const app=read("app.js"),agent=read("agent-storage-ui.js");assert.match(app,/\$\("chooseCloud"\)\.onclick=showCloudApplication/);assert.match(agent,/openRepositoryApplication\(onApprove\)/);assert.match(agent,/repositoryApplication\?repositoryApplication\(\):run\("connect",false\)/)});
