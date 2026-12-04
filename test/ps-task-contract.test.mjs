import test from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {PassThrough} from "node:stream";
import {createPsTasks} from "../tools/ps-pair-agent.mjs";
const policy={timeoutMs:100,maxOutputBytes:8,maxTasks:2,maxConcurrent:1,grantMs:1000,commands:{date:"Get-Date -Format o"},event:"test_ps"};
function fixture(enabled=true){
 let now=100,child,invocation;
 const api=createPsTasks({policy,ps:"powershell.exe",enabled,clock:()=>now,launch:(...args)=>{
 invocation=args;child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{queueMicrotask(()=>child.emit("close",null));return true};return child;
 }});
 return {api,child:()=>child,invocation:()=>invocation,advance:n=>{now+=n}};
}
test("disabled and expired execution fail closed",async()=>{
 const f=fixture(false);try{assert.equal((await f.api.call("ps_status")).executionReady,false);await assert.rejects(f.api.call("ps_execute",{command:"date"}),/execution_not_authorized/)}finally{f.api.close()}
 const g=fixture();try{g.advance(1001);await assert.rejects(g.api.call("ps_execute",{command:"date"}),/execution_not_authorized/)}finally{g.api.close()}
});
test("fixed command, output, concurrency and cancellation",async()=>{
 const f=fixture();try{
 await assert.rejects(f.api.call("ps_execute",{command:"unknown"}),/command_not_allowed/);
 const t=await f.api.call("ps_execute",{command:"date"});
 assert.equal(f.invocation()[2].shell,false);
 await assert.rejects(f.api.call("ps_execute",{command:"date"}),/task_busy/);
 f.child().stdout.write("abc");
 assert.equal((await f.api.call("ps_task_output",{id:t.id})).contentBase64,"YWJj");
 await f.api.call("ps_cancel",{id:t.id});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal((await f.api.call("ps_task_status",{id:t.id})).state,"cancelled");
 }finally{f.api.close()}
});
test("output cap stops the task",async()=>{
 const f=fixture();try{
 const t=await f.api.call("ps_execute",{command:"date"});
 f.child().stdout.write("0123456789");
 await new Promise(resolve=>setImmediate(resolve));
 const value=await f.api.call("ps_task_output",{id:t.id});
 assert.equal(value.bytes,8);assert.equal(value.truncated,true);assert.equal(value.state,"output_limit");
 }finally{f.api.close()}
});
