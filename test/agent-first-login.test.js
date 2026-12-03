import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
test("Agent entry is independent of background busy but protects stable repository scope",()=>{
 const source=readFileSync(new URL("../repository-ui.js",import.meta.url),"utf8"), app=readFileSync(new URL("../app.js",import.meta.url),"utf8");
 const code=source.match(/function agentAvailable\(\)\{[^{}]*\} function syncAgentState\(\)\{[^{}]*\} function syncMenuState\(\)\{[^{}]*\}/);assert.ok(code);assert.match(app,/finally\{busy=false;repoUI\?\.syncMenuState\(\)/);assert.match(source,/agentScope:\(\)=>agentAvailable\(\)\?/);
 const refresh={},button={},ctx={workspace:{mirrorPushActive:false},loaded:false,navigating:true,refreshing:false,saving:false,moveWriting:false,movePending:null,busy:true,mode:"",document:{body:{dataset:{page:"home"}}},$:()=>refresh,agentStorage:{button},user:{sub:"test"},root:{}};
 ctx.navBusy=()=>ctx.busy||ctx.navigating||ctx.refreshing||ctx.saving||ctx.moveWriting||ctx.movePending;ctx.context=()=>({user:ctx.user,root:ctx.root,busy:ctx.busy});runInNewContext(code[0],ctx);
 const verify=(agent,menu)=>{ctx.syncMenuState();assert.equal(button.disabled,agent);assert.equal(refresh.disabled,menu)};
 verify(true,true);ctx.loaded=true;verify(true,true);ctx.navigating=false;verify(false,true);ctx.busy=false;verify(false,false);ctx.mode="edit";verify(true,true);ctx.mode="";verify(false,false);ctx.refreshing=true;verify(true,true);ctx.refreshing=false;ctx.saving=true;verify(true,true);ctx.saving=false;ctx.document.body.dataset.page="workspace";verify(true,true);ctx.document.body.dataset.page="home";verify(false,false);ctx.workspace.mirrorPushActive=true;verify(true,true);ctx.workspace.mirrorPushActive=false;ctx.user=null;verify(true,false);
});
