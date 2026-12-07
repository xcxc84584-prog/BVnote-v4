import test from "node:test";
import assert from "node:assert/strict";
import {createAgentRuntime} from "../agent-runtime-tools.js";
const deviceId="12345678-1234-4234-8234-123456789abc";
test("workspace CTL path operations use paired local gateway without remote dispatch",async()=>{const calls=[];const runtime=createAgentRuntime({api:{},fileActions:true,workspaceAccess:{deviceId,valid:()=>true,path:async(name,args)=>{calls.push([name,args]);return {environments:[]}}},remoteRequest:()=>{throw Error("unexpected remote request")}});assert.deepEqual(await runtime.call("env_list",{deviceId}),{environments:[]});assert.deepEqual(calls,[["env_list",{}]]);await assert.rejects(runtime.call("env_list",{deviceId:"22345678-1234-4234-8234-123456789abc"}),/scope_expired/)});
