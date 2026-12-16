import test from "node:test";
import assert from "node:assert/strict";
import {createRemoteClient,remoteErrorCode} from "../tools/remote-agent-client.mjs";
const id="00000000-0000-4000-8000-000000000001";
test("remote client rejects insecure endpoints before connecting",()=>{
 assert.throws(()=>createRemoteClient({endpoint:"ws://example.invalid",owner:"owner",deviceId:id,credential:"a".repeat(64),call:()=>{}}));
});
test("remote client sends credentials in offered protocol, not URL",()=>{
 let captured;
 class MockSocket extends EventTarget{constructor(url,protocols){super();captured={url:String(url),protocols}}close(){}}
 const c=createRemoteClient({endpoint:"wss://example.invalid/remote-agent/connect",owner:"owner",deviceId:id,credential:"a".repeat(64),call:()=>{},WebSocketImpl:MockSocket});
 try{assert.ok(!captured.url.includes("a".repeat(64)));assert.equal(captured.protocols[1],"credential."+"a".repeat(64));assert.equal(new URL(captured.url).searchParams.get("device"),id);assert.equal(new URL(captured.url).searchParams.get("capacity"),"2")}finally{c.close()}
});

test("native error codes survive remote serialization without exposing exception text",()=>{for(const code of ["ENOENT","EACCES","EPERM","EBUSY","repository_not_found"])assert.equal(remoteErrorCode({code}),code);assert.equal(remoteErrorCode({code:"bad path /secret"}),"operation_failed");assert.equal(remoteErrorCode({code:"X".repeat(65)}),"operation_failed")});

test("recovery retries beyond the previous twelve attempts, and stops on confirmed revocation",t=>{
 t.mock.timers.enable({apis:["setTimeout","setInterval","Date"]});
 const sockets=[];
 class MockSocket extends EventTarget{constructor(){super();this.readyState=0;sockets.push(this)}
 close(code=1006,reason=""){this.readyState=3;const e=new Event("close");Object.assign(e,{code,reason});this.dispatchEvent(e)}
 send(){}}
 const c=createRemoteClient({endpoint:"wss://example.invalid/remote-agent/connect",owner:"owner",deviceId:id,credential:"a".repeat(64),call:()=>{},recovery:true,WebSocketImpl:MockSocket});
 try{for(let n=0;n<15;n++){sockets.at(-1).close();t.mock.timers.tick(30000)}assert.equal(sockets.length,16);sockets.at(-1).close(1008,"grant_revoked");t.mock.timers.tick(120000);assert.equal(sockets.length,16)}finally{c.close();t.mock.timers.reset()}
});

test("reconnects when a socket hangs and does not emit close",t=>{
 t.mock.timers.enable({apis:["setTimeout","setInterval","Date"]});
 const sockets=[];
 class MockSocket extends EventTarget{constructor(){super();this.readyState=0;sockets.push(this)}close(){this.readyState=2}send(){}}
 const client=createRemoteClient({endpoint:"wss://example.invalid/remote-agent/connect",owner:"owner",deviceId:id,credential:"a".repeat(64),call:()=>{},recovery:true,WebSocketImpl:MockSocket});
 try{t.mock.timers.tick(30000);t.mock.timers.tick(2000);assert.equal(sockets.length,2);sockets[1].readyState=1;sockets[1].dispatchEvent(new Event("open"));t.mock.timers.tick(20000);t.mock.timers.tick(3000);assert.ok(sockets.length>=3)}finally{client.close();t.mock.timers.reset()}
});
