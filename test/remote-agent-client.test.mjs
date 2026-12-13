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
