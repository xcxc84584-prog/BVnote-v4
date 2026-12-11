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

test("confirmed reset atomically removes every owner grant and audits without exposing credentials",async()=>{
 const ids=[id,"00000000-0000-4000-8000-000000000002"],invalidated=[];let mutations=0,logged=0;
 const sql=async(strings,...values)=>{const q=strings.join("?");
  if(q.includes("WITH removed AS")){mutations++;assert.match(q,/DELETE FROM cn_remote_devices WHERE owner=\?/);assert.match(q,/INSERT INTO cn_logs/);assert.equal(values[0],"owner");assert.equal(values[1],"owner");assert.ok(!q.includes("LIMIT"));return ids.map(device_id=>({device_id}))}
  if(q.includes("INSERT INTO cn_logs")){logged++;return []}throw Error(q)
 };
 const res=await remoteDeviceControl(req({action:"reset",confirm:true}),sql,{sub:"owner"},async id=>{invalidated.push(id)});
 assert.equal(res.status,200);const data=await res.json();assert.equal(data.removed,2);assert.equal(data.invalidationPending,0);assert.deepEqual(invalidated,ids);assert.equal(mutations,1);assert.equal(logged,1);assert.equal(data.credential,undefined)
});
test("reset requires confirmation, rejects foreign owner parameters, and fails closed on database error",async()=>{
 let writes=0;const sql=async(strings)=>{if(strings.join("").includes("WITH removed AS")){writes++;throw Error("db error")}return []};
 for(const [body,claims,status] of [[{action:"reset",confirm:true},null,401],[{action:"reset"}, {sub:"owner"},409],[{action:"reset",confirm:"true"},{sub:"owner"},409],[{action:"reset",confirm:true,owner:"other"},{sub:"owner"},400],[{action:"reset",confirm:true},{sub:"owner"},503]]){
  const res=await remoteDeviceControl(req(body),sql,claims,()=>{throw Error("unexpected invalidation")});assert.equal(res.status,status)
 }assert.equal(writes,1)
});
test("empty reset is idempotent and a failed disconnect is reported after durable revocation",async()=>{
 for(const rows of [[],[{device_id:id}]]){
  const res=await remoteDeviceControl(req({action:"reset",confirm:true}),async strings=>strings.join("").includes("WITH removed AS")?rows:[],{sub:"owner"},async()=>{throw Error("unavailable")});
  const data=await res.json();assert.equal(res.status,200);assert.equal(data.removed,rows.length);assert.equal(data.invalidationPending,rows.length)
 }
});
