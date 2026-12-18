import test from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {PassThrough} from "node:stream";
import {createPsTasks,createLocalPsAudit,createGlobalPsAudit,selectPsEngine} from "../tools/ps-pair-agent.mjs";
const policy={timeoutMs:100,maxOutputBytes:8,maxTasks:2,maxConcurrent:1,grantMs:1000,commands:{date:"Get-Date -Format o"},event:"test_ps"};
function fixture(enabled=true,fullAccess=()=>false){
 let now=100,child,invocation;
 const api=createPsTasks({policy,ps:"powershell.exe",enabled,fullAccess,clock:()=>now,launch:(...args)=>{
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

test("full grant accepts a raw script without diagnostic consent; ungranted raw input is rejected",async()=>{
 let full=true;const f=fixture(false,()=>full);try{
 const command="Get-Date | Select-Object -ExpandProperty Year";
 assert.equal((await f.api.call("ps_status")).fullCommandAuthorized,true);
 const t=await f.api.call("ps_execute",{command});
 assert.equal(Buffer.from(f.invocation()[1].at(-1),"base64").toString("utf16le"),command);
 await f.api.call("ps_cancel",{id:t.id});
 await new Promise(resolve=>setImmediate(resolve));
 full=false;await assert.rejects(f.api.call("ps_execute",{command}),/execution_not_authorized/);
 }finally{f.api.close()}
});
test("verified remote full grant is independent of the local diagnostics timer",async()=>{
 const f=fixture(false);try{
 const command="Write-Output 'hello'";
 await assert.rejects(f.api.call("ps_execute",{command},{remote:true}),/execution_not_authorized/);
 const t=await f.api.call("ps_execute",{command},{remote:true,remoteGrant:true});
 assert.equal(Buffer.from(f.invocation()[1].at(-1),"base64").toString("utf16le"),command);
 assert.equal((await f.api.call("ps_task_status",{id:t.id},{remote:true,owned:true})).id,t.id);
 }finally{f.api.close()}
});

test("chat audit is persisted before launch and terminal result waits for final record",async()=>{
 let spawned=0,child,events=[];const api=createPsTasks({policy,ps:"powershell.exe",fullAccess:()=>true,onStart:async(log)=>events.push(["start",log.state]),onFinish:async(log)=>events.push(["finish",log.state]),launch:()=>{spawned++;assert.deepEqual(events,[["start","running"]]);child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>queueMicrotask(()=>child.emit("close",null));return child}});
 try{const t=await api.call("ps_execute",{command:"Write-Output 42"},{audit:{required:true,valid:()=>true}});assert.equal(spawned,1);assert.equal(t.logState,"pending");child.emit("close",0);const end=await api.call("ps_task_status",{id:t.id});assert.equal(end.logState,"saved");assert.deepEqual(events,[["start","running"],["finish","completed"]])}finally{api.close()}
});
test("audit failure blocks actual PowerShell launch",async()=>{let spawned=false;const api=createPsTasks({policy,ps:"powershell.exe",fullAccess:()=>true,onStart:async()=>{throw Error("disk unavailable")},launch:()=>{spawned=true;throw Error("unexpected")}});try{await assert.rejects(api.call("ps_execute",{command:"Write-Output 42"},{audit:{required:true,valid:()=>true}}),/ps_record_required/);assert.equal(spawned,false)}finally{api.close()}});

test("exit drains stdout and completes without waiting forever for close",async()=>{const f=fixture();try{const t=await f.api.call("ps_execute",{command:"date"});f.child().stdout.write("ok");f.child().emit("exit",0);await new Promise(resolve=>setTimeout(resolve,1600));const end=await f.api.call("ps_task_output",{id:t.id});assert.equal(end.state,"completed");assert.equal(end.exitCode,0);assert.equal(end.contentBase64,"b2s=");const next=await f.api.call("ps_execute",{command:"date"});assert.notEqual(next.id,t.id)}finally{f.api.close()}});

test("native Windows PSChat handles quoted commands and successive runs",{skip:process.platform!=="win32",timeout:80000},async()=>{const logs=[];const api=createPsTasks({policy:{...policy,timeoutMs:30000,maxOutputBytes:16384,drainMs:1500,killGraceMs:3000},ps:"powershell.exe",fullAccess:()=>true,onStart:async()=>{},onFinish:async record=>logs.push(record)});try{for(const command of ["Write-Output 'PSChat 01: OK'; $PSVersionTable.PSVersion.ToString()","Write-Output 'PSChat 02: OK'"]){const t=await api.call("ps_execute",{command},{audit:{required:true,valid:()=>true}});let end;const deadline=Date.now()+35000;do{end=await api.call("ps_task_output",{id:t.id});if(end.ended!==null)break;await new Promise(resolve=>setTimeout(resolve,50))}while(Date.now()<deadline);assert.equal(end.state,"completed",JSON.stringify(end));assert.equal(end.exitCode,0);assert.equal(end.logState,"saved");assert.match(Buffer.from(end.contentBase64,"base64").toString("utf8"),/PSChat 0[12]: OK/)}assert.equal(logs.length,2)}finally{api.close()}});

test("full authorized PowerShell continues after capture cap; output is paginated",async()=>{let child;const api=createPsTasks({policy:{...policy,timeoutMs:null,outputPageBytes:4},ps:"powershell.exe",fullAccess:()=>true,launch:()=>{child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{throw Error("unexpected kill")};return child}});try{const t=await api.call("ps_execute",{command:"Write-Output 123456789"});child.stdout.write("0123456789");let first=await api.call("ps_task_output",{id:t.id});assert.equal(first.state,"running");assert.equal(first.truncated,true);assert.equal(first.hasMore,true);assert.equal(first.nextOffset,4);assert.equal(Buffer.from(first.contentBase64,"base64").toString(),"0123");child.emit("close",0);let last=await api.call("ps_task_output",{id:t.id,offset:4});assert.equal(last.state,"completed");assert.equal(last.hasMore,false);assert.equal(last.nextOffset,8);assert.equal(Buffer.from(last.contentBase64,"base64").toString(),"4567")}finally{api.close()}});

test("bounded PS scheduler launches independent jobs, queues excess, and cancels queued work",async()=>{
 const children=[];const api=createPsTasks({policy:{...policy,maxTasks:8,maxConcurrent:2,maxQueued:2,timeoutMs:null},ps:"powershell.exe",fullAccess:()=>true,launch:()=>{const c=new EventEmitter();c.stdout=new PassThrough();c.stderr=new PassThrough();c.kill=()=>{queueMicrotask(()=>c.emit("close",null));return true};children.push(c);return c}});
 try{const a=await api.call("ps_execute",{command:"Write-Output A",parallel:true});const b=await api.call("ps_execute",{command:"Write-Output B",parallel:true});const c=await api.call("ps_execute",{command:"Write-Output C"});const d=await api.call("ps_execute",{command:"Write-Output D",parallel:true});assert.equal(children.length,2);assert.equal(c.state,"queued");assert.equal(d.state,"queued");await assert.rejects(api.call("ps_execute",{command:"Write-Output E"}),/task_busy/);await api.call("ps_cancel",{id:d.id});children[0].emit("close",0);await new Promise(r=>setImmediate(r));assert.equal(children.length,2);children[1].emit("close",0);await new Promise(r=>setImmediate(r));assert.equal(children.length,3);assert.equal((await api.call("ps_task_status",{id:c.id})).state,"running");assert.equal((await api.call("ps_task_status",{id:d.id})).state,"cancelled");children[2].emit("close",0);assert.equal((await api.call("ps_task_status",{id:a.id})).state,"completed");assert.equal((await api.call("ps_task_status",{id:b.id})).state,"completed")}finally{api.close()}
});

test("PS task history, output and cancellation are isolated by authenticated actor",async()=>{const f=fixture(false,()=>true);try{const a=await f.api.call("ps_execute",{command:"Get-Date"},{actor:"A"});assert.deepEqual((await f.api.call("ps_history",{},{actor:"B"})).tasks,[]);await assert.rejects(f.api.call("ps_task_output",{id:a.id},{actor:"B"}),/task_not_found/);await assert.rejects(f.api.call("ps_cancel",{id:a.id},{actor:"B"}),/task_not_found/);assert.equal((await f.api.call("ps_task_status",{id:a.id},{actor:"A"})).id,a.id)}finally{f.api.close()}});
test("queued audit persists before launch, uses a stable submission stamp and can be cancelled",async()=>{const children=[],logs=[];let now=100;const api=createPsTasks({policy:{...policy,maxTasks:4,maxQueued:2,timeoutMs:null},ps:"powershell.exe",fullAccess:()=>true,clock:()=>now,onStart:async l=>logs.push(l),onFinish:async l=>logs.push(l),launch:()=>{const c=new EventEmitter();c.stdout=new PassThrough();c.stderr=new PassThrough();c.kill=()=>queueMicrotask(()=>c.emit("close",null));children.push(c);return c}});try{await api.call("ps_execute",{command:"A"});now=200;const b=await api.call("ps_execute",{command:"B"},{audit:{required:true,valid:()=>true}});assert.equal(b.state,"queued");assert.equal(logs[0].state,"queued");now=300;children[0].emit("close",0);await new Promise(r=>setImmediate(r));assert.equal(children.length,2);assert.equal(logs.find(l=>l.id===b.id&&l.state==="running").submitted,200);children[1].emit("close",0);const end=await api.call("ps_task_status",{id:b.id});assert.equal(end.logState,"saved");assert.equal(end.queueMs,100)}finally{api.close()}});

test("PS metadata recovers interrupted tasks without replay and persists capacity",async()=>{let saved={capacity:2,tasks:[{id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",actor:"A",state:"running",started:1,submitted:1}]},launches=0;const api=createPsTasks({policy:{...policy,maxConcurrentLimit:16,maxTasks:96,maxQueued:64},ps:"powershell.exe",fullAccess:()=>true,stateStore:{load:()=>saved,save:v=>{saved=v;return true}},launch:()=>{launches++;throw Error("unexpected replay")}});try{assert.equal(api.stats().capacity,2);assert.equal(api.configure(8).capacity,8);assert.equal(saved.capacity,8);const h=await api.call("ps_history",{},{actor:"A"});assert.equal(h.tasks[0].state,"interrupted");assert.equal(h.tasks[0].outputAvailable,false);assert.equal(launches,0);await assert.rejects(api.call("ps_task_output",{id:h.tasks[0].id},{actor:"A"}),/output_unavailable/);assert.equal((await api.call("ps_history",{},{actor:"B"})).tasks.length,0);assert.throws(()=>api.configure(17),/invalid_arguments/)}finally{api.close()}});

test("native named PS session retains variables, and a different session does not share them",{skip:process.platform!=="win32",timeout:90000},async()=>{const api=createPsTasks({policy:{...policy,timeoutMs:25000,maxOutputBytes:65536,maxTasks:8,maxConcurrent:2,maxQueued:4},ps:"powershell.exe",fullAccess:()=>true});async function run(command,session){const task=await api.call("ps_execute",{command,session},{actor:"A"});const deadline=Date.now()+30000;let v;do{v=await api.call("ps_task_output",{id:task.id},{actor:"A"});if(v.ended!==null)break;await new Promise(r=>setTimeout(r,50))}while(Date.now()<deadline);assert.equal(v.state,"completed",JSON.stringify(v));return Buffer.from(v.contentBase64,"base64").toString("utf8")}try{await run("$clusterTestValue = 73","build");assert.match(await run("Write-Output $clusterTestValue","build"),/73/);assert.match(await run("if ($null -eq $clusterTestValue) { Write-Output 'isolated' }","other"),/isolated/);assert.equal((await api.call("ps_session_list",{},{actor:"B"})).sessions.length,0);await api.call("ps_session_close",{session:"build"},{actor:"A"})}finally{api.close()}});

test("missing repository fallback commits local audit before spawn and records completion",async()=>{let stored=null,child,started=0;const audit={required:true,destination:"local",owner:"owner",identity:"actor",reason:"repository_not_found",valid:()=>true};const log=createLocalPsAudit({store:{load:()=>stored,save:v=>{stored=JSON.parse(JSON.stringify(v));return true}}});const api=createPsTasks({policy,ps:"powershell.exe",fullAccess:()=>true,defaultCwd:"safe",onStart:(r,a)=>log.write(r,a),onFinish:(r,a)=>log.write(r,a),launch:(file,args,opts)=>{started++;assert.equal(opts.cwd,"safe");assert.equal(Object.values(stored.records)[0].log.state,"running");child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{};return child}});try{const t=await api.call("ps_execute",{command:"Write-Output 42"},{audit,actor:"actor"});assert.equal(t.auditDestination,"local");assert.equal(started,1);child.stdout.write("private output");child.emit("close",0);const done=await api.call("ps_task_status",{id:t.id},{actor:"actor"});assert.equal(done.state,"completed");assert.equal(done.logState,"saved");assert.equal(stored.records[t.id].log.state,"completed");assert.equal(stored.records[t.id].log.streams[0].text,"")}finally{api.close()}});
test("local audit storage failure blocks launch; engine unavailable is reported separately",async()=>{const audit={required:true,destination:"local",owner:"owner",identity:"actor",valid:()=>true};const log=createLocalPsAudit({store:{load:()=>null,save:()=>false}});let launched=false,engine=true;const api=createPsTasks({policy,ps:"powershell.exe",fullAccess:()=>true,engineReady:()=>engine,onStart:(r,a)=>log.write(r,a),onFinish:(r,a)=>log.write(r,a),launch:()=>{launched=true;throw Error("unexpected")}});try{await assert.rejects(api.call("ps_execute",{command:"version"},{audit}),/audit_store_unavailable/);assert.equal(launched,false);const h=await api.call("ps_history");assert.equal(h.tasks[0].failureStage,"audit");engine=false;const status=await api.call("ps_status");assert.equal(status.authorized,true);assert.equal(status.engineReady,false);assert.equal(status.executionReady,false);await assert.rejects(api.call("ps_execute",{command:"version"}),/powershell_unavailable/)}finally{api.close()}});
test("engine selection probes trusted Windows paths, falls back only before command execution",()=>{let count=0;const e=selectPsEngine({env:{SystemRoot:"C:\\Windows",ProgramFiles:"C:\\Program Files"},run:(file,args)=>{count++;return count===1?{status:null,error:Error("ENOENT")}:{status:0,stdout:"7.4.0"}}});assert.equal(count,2);assert.match(e.ps,/pwsh\.exe$/);assert.equal(e.version,"7.4.0");assert.throws(()=>selectPsEngine({env:{},run:()=>({status:1})}),/powershell_unavailable/)});

test("global audit isolates owners, captures execution location, rejects active deletion and preserves masked output",async()=>{const {mkdtempSync,rmSync}=await import("node:fs"),{tmpdir}=await import("node:os"),{join}=await import("node:path");const dir=mkdtempSync(join(tmpdir(),"cluster-global-ps-"));try{const log=createGlobalPsAudit({dir,pageSize:2}),id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",audit={owner:"owner",identity:"actor",agentName:"Agent",executionLocation:"Map / Chat",valid:()=>true},row={id,type:"powershell",state:"running",started:100,submitted:100,streams:[{stream:"stdout",text:"masked output",rawBase64:"unsafe"}]};log.write(row,audit);assert.equal(log.list("other").total,0);assert.equal(log.list("owner").items[0].psRecord.executionLocation,"Map / Chat");assert.throws(()=>log.remove("owner",id),/ps_log_active/);log.write({...row,state:"completed"},audit);assert.equal(log.list("owner").items[0].psRecord.streams[0].text,"masked output");assert.equal(log.list("owner").items[0].psRecord.streams[0].rawBase64,undefined);log.remove("other",id);assert.equal(log.list("owner").total,1);log.remove("owner",id);assert.equal(log.list("owner").total,0)}finally{rmSync(dir,{recursive:true,force:true})}});

test("unbound global audit is committed before spawn and finalizes with NULL location even after route change",async()=>{const {mkdtempSync,rmSync}=await import("node:fs"),{tmpdir}=await import("node:os"),{join}=await import("node:path");const dir=mkdtempSync(join(tmpdir(),"cluster-global-ps-"));let child,valid=true;const log=createGlobalPsAudit({dir}),audit={required:true,destination:"global",owner:"owner",identity:"actor",agentName:"Agent",executionLocation:null,valid:()=>valid};const api=createPsTasks({policy,ps:"powershell.exe",fullAccess:()=>true,onStart:(r,a)=>log.write(r,a),onFinish:(r,a)=>log.write(r,a),launch:()=>{assert.equal(log.list("owner").items[0].psRecord.state,"running");child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{};return child}});try{const task=await api.call("ps_execute",{command:"Write-Output 42"},{audit,actor:"actor"});assert.equal(task.auditDestination,"global");valid=false;child.emit("close",0);const done=await api.call("ps_task_status",{id:task.id},{actor:"actor"});assert.equal(done.logState,"saved");assert.equal(log.list("owner").items[0].psRecord.executionLocation,null)}finally{api.close();rmSync(dir,{recursive:true,force:true})}});

test("health probes share a flight, try only known engines and never retry the command",async()=>{
 const {createPsHealth}=await import("../tools/ps-pair-agent.mjs");
 const calls=[],env={SystemRoot:"C:\\Windows",ProgramFiles:"C:\\Program Files"};
 const initial=selectPsEngine({env,run:()=>({status:0,stdout:"5.1"})}).ps;
 const health=createPsHealth({initial,env,run:(file,args,options,done)=>{
  calls.push(file);assert.equal(options.timeout,8000);assert.equal(args.at(-1),"exit 0");
  queueMicrotask(()=>done(file===initial?{killed:true}:null));
 }});
 assert.deepEqual(await Promise.all([health.ready(),health.ready()]),[true,true]);
 assert.equal(calls.length,2);assert.match(health.current(),/pwsh\.exe$/);
 const spawned=[];
 const api=createPsTasks({ps:initial,policy,fullAccess:()=>true,engineReady:health.ready,
  currentEngine:health.current,launch:file=>{spawned.push(file);throw Error("launch failed")}});
 try{await assert.rejects(api.call("ps_execute",{command:"test"}),/spawn_failed/);
  assert.deepEqual(spawned,[health.current()]);assert.equal(calls.length,2);
 }finally{api.close()}
});

test("timeout reason is safe and short-lived, and revocation during probe blocks dispatch",async()=>{
 const {createPsHealth}=await import("../tools/ps-pair-agent.mjs");
 let now=1,grant=true;
 const health=createPsHealth({env:{},initial:selectPsEngine({env:{},run:()=>({status:0,stdout:"5.1"})}).ps,
  clock:()=>now,run:(_file,_args,_options,done)=>done(now===1?{killed:true,message:"secret"}:null)});
 assert.equal(await health.ready(),false);assert.equal(health.diagnostic().reason,"timeout");
 assert.ok(!JSON.stringify(health.diagnostic()).includes("secret"));
 now+=1100;assert.equal(await health.ready(),true);
 let spawned=false;
 const api=createPsTasks({policy,ps:"ps",fullAccess:()=>grant,engineReady:async()=>{grant=false;return true},launch:()=>{spawned=true}});
 try{await assert.rejects(api.call("ps_execute",{command:"test"}),/scope_expired/);assert.equal(spawned,false)}finally{api.close()}
});

test("queued tasks snapshot the binding at dispatch and retain it at completion",async()=>{
 const events=[],children=[];let location="Chat A";
 const audit=()=>({required:true,destination:"global",valid:()=>true,resolveLocation:async()=>location});
 const save=(r,a)=>events.push([r.state,a.executionLocation??null]);
 const api=createPsTasks({ps:"ps",policy:{...policy,timeoutMs:null,maxQueued:2},fullAccess:()=>true,onStart:save,onFinish:save,launch:()=>{
  const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();children.push(child);return child;
 }});
 try{
  await api.call("ps_execute",{command:"one"},{audit:audit()});
  await api.call("ps_execute",{command:"two"},{audit:audit()});
  location="Map B";children[0].emit("close",0);await new Promise(resolve=>setImmediate(resolve));
  location=null;children[1].emit("close",0);await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(events.filter(([state])=>state==="completed"),[["completed","Chat A"],["completed","Map B"]]);
  assert.deepEqual(events.filter(([state])=>state==="running"),[["running","Chat A"],["running","Map B"]]);
 }finally{api.close()}
});

test("the shared viewer displays NULL for missing bindings and preserves names",async()=>{
 const {psLocation}=await import("../ps-log-viewer.js");
 for(const value of [null,undefined,"","  "])assert.equal(psLocation({executionLocation:value}),"NULL");
 assert.equal(psLocation({executionLocation:"研究 Map"}),"研究 Map");
});

test("Windows health check uses the selected executable without a chat binding",{skip:process.platform!=="win32"},async()=>{
 const {createPsHealth}=await import("../tools/ps-pair-agent.mjs");
 const {ps}=selectPsEngine({timeout:8000});
 const health=createPsHealth({initial:ps});
 assert.equal(await health.ready(),true);
 assert.equal(health.diagnostic().exitCode,0);
});

test("durable request receipts refuse duplicate, mismatched and unknown execution after a restart",async()=>{
 const receipts=new Map();let saved=null,launches=0,child;
 const store={load:()=>saved,save:v=>{saved=structuredClone(v);return true}};
 const receiptStore=id=>({load:()=>receipts.get(id)||null,save:v=>{receipts.set(id,v);return true}});
 const options={policy,ps:"powershell.exe",fullAccess:()=>true,stateStore:store,receiptStore,launch:()=>{launches++;child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{};return child}};
 const requestId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",access={actor:"A",requestId};const api=createPsTasks(options);
 try{
  const first=await api.call("ps_execute",{command:"date"},access);assert.equal(first.id,requestId);
  assert.equal((await api.call("ps_execute",{command:"date"},access)).id,requestId);assert.equal(launches,1);
  await assert.rejects(api.call("ps_execute",{command:"other"},access),/request_id_conflict/);
  await assert.rejects(api.call("ps_execute",{command:"date"},{...access,actor:"B"}),/request_id_conflict/);
  const crashSnapshot=structuredClone(saved);child.emit("close",0);api.close();saved=crashSnapshot;
  const restored=createPsTasks(options);try{assert.equal((await restored.call("ps_execute",{command:"date"},access)).state,"interrupted");assert.equal(launches,1)}finally{restored.close()}
  saved=null;const lost=createPsTasks(options);try{await assert.rejects(lost.call("ps_execute",{command:"date"},access),/task_outcome_unknown/);assert.equal(launches,1)}finally{lost.close()}
 }finally{api.close()}
});
test("failed durable checkpoint prevents command launch",async()=>{
 let launches=0;const api=createPsTasks({policy,ps:"powershell.exe",fullAccess:()=>true,stateStore:{load:()=>null,save:()=>false},launch:()=>{launches++;throw Error("unexpected")}});
 try{await assert.rejects(api.call("ps_execute",{command:"date"},{actor:"A"}),/scheduler_persist_failed/);assert.equal(launches,0)}finally{api.close()}
});

test("global audit page isolates malformed file without deleting it or exposing another owner",async()=>{
 const {mkdtempSync,rmSync,readdirSync,writeFileSync,readFileSync}=await import("node:fs"),{tmpdir}=await import("node:os"),{join}=await import("node:path");
 const dir=mkdtempSync(join(tmpdir(),"cluster-global-ps-"));
 try{
  const events=[],log=createGlobalPsAudit({dir,pageSize:1,record:e=>events.push(e)}),a={owner:"owner",identity:"actor",agentName:"Agent",valid:()=>true},first="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",second="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  for(const [id,stamp] of [[first,100],[second,200]])log.write({id,type:"powershell",state:"completed",started:stamp,submitted:stamp,streams:[]},a);
  const broken=readdirSync(dir).find(n=>n.includes(second));writeFileSync(join(dir,broken),"{broken");
  const page=log.list("owner",{offset:0,limit:1});assert.equal(page.total,2);assert.equal(page.items.length,0);assert.equal(page.unavailable,1);assert.equal(page.next,1);
  const following=log.list("owner",{offset:page.next,limit:1});assert.equal(following.items[0].id,first);assert.equal(following.next,null);assert.equal(following.unavailable,0);
  assert.equal(log.list("other").total,0);assert.equal(readFileSync(join(dir,broken),"utf8"),"{broken");assert.ok(events.some(e=>e.event==="ps_audit_record_read_failed"&&e.ok===false));
 }finally{rmSync(dir,{recursive:true,force:true})}
});
