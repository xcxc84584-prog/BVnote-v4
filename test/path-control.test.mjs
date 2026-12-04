import test from "node:test";
import assert from "node:assert/strict";
import {createPathControl} from "../tools/path-control.mjs";
import {createPathControlServer} from "../tools/path-control-http.mjs";
import {once} from "node:events";
import {CORE} from "../linkcore.js";
const owner="test",scope="root",rule={path:"C:\\Work",mask:12,mode:"allow",enabled:true,expiresAt:null},policy={enabled:true,rules:[rule]},request={trace:"trace",operation:"fs_write",path:"C:\\Work\\a.txt",mask:4};
test("one shot approval, revision guard and lease revocation",async()=>{
 let now=1000;const c=createPathControl({owner,scope,now:()=>now});
 assert.equal(await c.approve(request),false);
 c.sync({owner,scope,revision:1,policy});
 const p=c.approve(request),id=c.list()[0].id;
 assert.equal(c.decide(id,true),true);assert.equal(await p,true);assert.equal(c.decide(id,true),false);
 const p2=c.approve(request);c.sync({owner,scope,revision:2,policy:{...policy,enabled:false}});assert.equal(await p2,false);
 assert.throws(()=>c.sync({owner,scope,revision:1,policy}));
 c.sync({owner,scope,revision:3,policy});const p3=c.approve(request);now+=CORE.agentAPI.permissionPolicy.timeoutMs+1;assert.equal(c.list().length,0);assert.equal(await p3,false);assert.equal(c.loadPolicy().enabled,false);
});
test("control HTTP rejects missing token and wrong origin",async()=>{
 const c=createPathControl({owner,scope});const token="a".repeat(64),server=createPathControlServer({control:c,token});
 await once(server,"listening");const url="http://127.0.0.1:"+server.address().port+"/v1/control/sync";
 const post=(origin,auth)=>fetch(url,{method:"POST",headers:{Origin:origin,Authorization:auth,"Content-Type":"application/json"},body:JSON.stringify({owner,scope,revision:1,policy})});
 try{assert.equal((await post("https://example.invalid","Bearer "+token)).status,403);
 assert.equal((await post(CORE.agentAPI.localPS.origin,"Bearer "+"b".repeat(64))).status,403);
 assert.equal((await post(CORE.agentAPI.localPS.origin,"Bearer "+token)).status,200);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
});
