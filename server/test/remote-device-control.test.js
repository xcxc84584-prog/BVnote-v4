import test from "node:test";
import assert from "node:assert/strict";
import {remoteGrantExpiry,parseRemoteMessage,REMOTE_AGENT} from "../../remote-agent-protocol.js";
import {remoteDeviceControl} from "../remote-device-control.js";
const id="00000000-0000-4000-8000-000000000001";
const req=(body,method="POST")=>new Request("https://example.invalid/user/remote-device",{method,headers:{"Content-Type":"application/json"},...(method==="POST"?{body:JSON.stringify(body)}:{})});
test("remote credential durations are bounded or explicitly persistent",()=>{
 assert.equal(remoteGrantExpiry(null),null);
 assert.equal(remoteGrantExpiry(1,0),60000);
 for(const value of [0,-1,undefined,1.5,1441,"1"])assert.throws(()=>remoteGrantExpiry(value));
});
test("remote protocol rejects unknown operations and oversized messages",()=>{
 const task={version:REMOTE_AGENT.version,type:"task",id,operation:"ps_status",arguments:{}};
 assert.deepEqual(parseRemoteMessage(JSON.stringify(task)),task);
 assert.throws(()=>parseRemoteMessage(JSON.stringify({...task,operation:"shell"})));
 assert.throws(()=>parseRemoteMessage(" ".repeat(REMOTE_AGENT.maxMessageBytes+1)));
 assert.throws(()=>parseRemoteMessage(JSON.stringify({...task,version:99})));
});
test("device management requires authentication and explicit issuance confirmation",async()=>{
 const sql=()=>{throw Error("unexpected database access")};
 assert.equal((await remoteDeviceControl(req({action:"list"}),sql,null)).status,401);
 assert.equal((await remoteDeviceControl(req({action:"issue",deviceId:id,durationMinutes:null}),sql,{sub:"owner"})).status,409);
 assert.equal((await remoteDeviceControl(req({action:"issue",deviceId:id,durationMinutes:0,confirm:true}),sql,{sub:"owner"})).status,400);
 assert.equal((await remoteDeviceControl(req({}, "GET"),sql,{sub:"owner"})).status,405);
});
test("device listing scopes the SQL query to the authenticated owner",async()=>{
 const sql=async(strings,...values)=>{assert.match(strings.join("?"),/WHERE owner=/);assert.deepEqual(values,["owner"]);return [{device_id:id,expires_at:null,revoked_at:null}]};
 const res=await remoteDeviceControl(req({action:"list",owner:"other"}),sql,{sub:"owner"});
 assert.equal(res.status,200);
 const result=await res.json();assert.equal(result.devices[0].device_id,id);assert.ok(result.trace);assert.equal(result.devices[0].digest,undefined);
});
