import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {createAttention} from "../attention.js";
import {chatTransferEnabled} from "../sync-policy.js";
const source=readFileSync(new URL("../app.js",import.meta.url),"utf8");
test("bootstrap invokes full login route and route resets both hints",()=>{
 const order=[],cloudCalls=[],nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,{id,hidden:false,before(node){order.push([id,node.id])},classList:{toggle(k,v){this[k]=v}}});return nodes.get(id)};
 const document={body:{dataset:{}}},attention=createAttention(()=>{throw Error("no storage")});
 let resumes=0;
 const context={document,attention,$,chatTransferEnabled,cloudProgress:{availability(){}},menu(){},repoMenu(){},cloudMenu(open,reason){cloudCalls.push([open,reason])},user:null,record(){},CORE:{routes:{login:"login",home:"home",workspace:"workspace"}},status(){},repoUI:{route(){},resumeAgentStorage(){resumes++}}};
 runInNewContext(source.split("\n").filter(l=>l.startsWith("function refreshLoginAttention")||l.startsWith("function page(")).join("\n"),context);
 assert.match(source,/repoUI=initRepositories\([^\n]+;page\("login"\);/);
 context.page("login");assert.equal($("wsCloud").hidden,true);assert.deepEqual(cloudCalls.at(-1),[false,"route"]);assert.deepEqual(order.at(-1),["repoBack","wsCloud"]);assert.equal($("settings").classList.attention,true);assert.equal($("language").classList.attention,true);
 attention.dismiss("settings");attention.dismiss("language");context.refreshLoginAttention();assert.equal($("settings").classList.attention,false);
 assert.match(source,/await storageStage\(record,activeStorageChain,storageEvents.indexLoad,async\(\)=>\{await repoUI.load\(h,user.sub\);if\(!repoUI.loaded\).*?\}\}\);if\(!user\?\.visitor\)repoUI.resumeAgentStorage\(\)/);context.page("home");assert.equal($("wsCloud").hidden,true);assert.equal($("language").classList.attention,false);assert.equal(resumes,0);
 context.page("login");assert.equal($("settings").classList.attention,true);assert.equal($("language").classList.attention,true);assert.equal(resumes,0);
});
