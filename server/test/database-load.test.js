import test from "node:test";
import assert from "node:assert/strict";
import {requestAccountAccess} from "../account-lists.js";
import {readFileSync} from "node:fs";
test("same owner is read once per request; fresh requests see revoked membership",async()=>{
 let queries=0,blocked=false;
 const sql=async(_q,owner)=>{queries++;return [{member:owner==="a"&&!blocked,developer:false,blocked}]};
 const first=requestAccountAccess(sql);
 const [a,b]=await Promise.all([first("a"),first("a")]);
 assert.deepEqual(a,b);assert.equal(queries,1);
 await first("b");assert.equal(queries,2);
 blocked=true;
 const next=requestAccountAccess(sql);
 assert.equal((await next("a")).blocked,true);assert.equal(queries,3);
});
test("database failure is not converted into an authorization grant",async()=>{
 const access=requestAccountAccess(async()=>{throw Error("db unavailable")});
 await assert.rejects(access("a"),/db unavailable/);
});
test("maintenance cron does not run every 15 minutes",()=>{
 const config=readFileSync(new URL("../wrangler.toml",import.meta.url),"utf8");
 assert.match(config,/crons = \["0 \* \* \* \*"\]/);
});

import {RemoteAgentChannel} from "../remote-agent-channel.js";
const ping=JSON.stringify({version:1,type:"ping"});
test("recovery ping checks device and policy together; revoked device never gets pong",async()=>{
 const channel=new RemoteAgentChannel({},{}),sent=[],closed=[];
 const device={recovery:true,ws:{send:s=>sent.push(JSON.parse(s)),close:(code,reason)=>closed.push(reason)}};
 channel.connection=device;
 let reads=0;
 channel.valid=()=>{throw Error("unexpected duplicate device query")};
 channel.heartbeat=async()=>{reads++;return {revision:7,policy:{enabled:false,rules:[]}}};
 await channel.receive(device,ping);
 assert.equal(reads,1);assert.deepEqual(sent.map(x=>x.type),["policy","pong"]);assert.equal(sent[0].revision,7);
 channel.heartbeat=async()=>null;
 await channel.receive(device,ping);
 assert.equal(channel.connection,null);assert.deepEqual(closed,["grant_revoked"]);assert.equal(sent.length,2);
});
test("recovery ping fails closed on database failure",async()=>{
 const channel=new RemoteAgentChannel({},{}),closed=[];
 const device={recovery:true,ws:{send:()=>assert.fail("unexpected send"),close:(_code,reason)=>closed.push(reason)}};
 channel.connection=device;
 channel.heartbeat=async()=>{throw Error("database unavailable")};
 await channel.receive(device,ping);
 assert.deepEqual(closed,["device_offline"]);assert.equal(channel.connection,null);
});
