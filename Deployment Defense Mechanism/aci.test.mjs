import test from 'node:test';
import assert from 'node:assert/strict';
import {applyBoard,config,levelForAgent,tools,collaborationTools} from '../aci.js';
const m={id:'mcp',host:false},h={id:'api',host:true};
function fixture(){
 const board={};
 const run=(name,args={},actor=m,now=10)=>applyBoard(board,actor,name,args,now);
 return {board,run};
}
test('L8 is never accepted from remote level controls or delegated prompts',()=>{
 for(const level of [0,8,9,1.5,"7",null,true,NaN])assert.throws(()=>levelForAgent(level));
 for(let i=1;i<=7;i++)assert.equal(levelForAgent(i),i);
 const {run}=fixture();
 for(const op of ['agent_trigger','agent_set_level'])assert.throws(()=>run(op,{level:8,prompt:'x',operation_id:'key'}));
 assert.ok(tools.every(t=>t.inputSchema.additionalProperties===false));
});
test('idempotent dispatch, one owner, expiry and unknown side effects',()=>{
 const {run}=fixture(),p={operation_id:'x',level:7,prompt:'hello'};
 const a=run('agent_trigger',p);
 assert.equal(run('agent_trigger',p).id,a.id);
 assert.throws(()=>run('agent_trigger',{...p,level:5}));
 assert.equal(run('task_claim').task,null);
 const {task}=run('task_claim',{},h);
 assert.equal(task.id,a.id);
 assert.equal(run('task_claim',{},h).task,null);
 assert.throws(()=>run('task_complete',{task_id:a.id,lease_id:task.lease},h,11+config.lease));
 assert.equal(run('task_get',{task_id:a.id},h,12+config.lease).state,'RECOVERY');
});
test('presence is recent activity, not a guarantee of a connected MCP worker',()=>{
 const {board,run}=fixture();board.seen=10;board.mcpSeen=10;
 assert.equal(run('task_board_info',{},h,10).mcpRecentlySeen,true);
 assert.equal(run('task_list',{},h,10+config.offline).mcpRecentlySeen,false);
 assert.equal(run('task_list',{},h,10+config.offline).online,false);
});
test('agents may take their own dependency tasks but cannot take a live lease',()=>{
 const {run}=fixture();
 const a=run('task_publish',{operation_id:'p',prompt:'work'},h);
 const b=run('task_publish',{operation_id:'c',prompt:'dependent',dependencies:a.id,priority:9},m);
 assert.throws(()=>run('task_publish',{operation_id:'bad',prompt:'bad',dependencies:'unknown'}));
 const {task}=run('task_claim',{},h);
 assert.equal(task.id,a.id);assert.equal(run('task_claim').task,null);
 const ref={task_id:a.id,lease_id:task.lease};
 assert.throws(()=>run('task_complete',ref));
 run('task_complete',{...ref,result:'ok'},h);
 assert.equal(run('task_claim').task.id,b.id);
});

test('model self-claim cannot take MAP or trigger leases, but delegated agents may publish work',()=>{
 const {run}=fixture(),model={...h,workOnly:true};
 const map=run('map_create_node',{operation_id:'map',parent_id:'root',name:'child'},h);
 const p=run('task_publish',{operation_id:'work',prompt:'prepare'},h);
 assert.equal(run('task_claim',{task_id:map.id},model).task,null);
 assert.equal(run('task_claim',{},model).task.id,p.id);
 assert.equal(run('task_claim',{},model).task,null);
 assert.ok(collaborationTools(true,true).some(t=>t.name==='task_publish'));
 assert.ok(collaborationTools(true,true).some(t=>t.name==='task_claim'));
 assert.ok(!collaborationTools(true,true).some(t=>t.name==='agent_trigger'||t.name==='agent_set_level'));
});
test('unknown result stays in recovery and retains blocked dependencies',()=>{
 const {run}=fixture();
 const p=run('task_publish',{operation_id:'p',prompt:'parent'});
 const c=run('task_publish',{operation_id:'c',prompt:'child',dependencies:p.id});
 const {task}=run('task_claim',{},h);
 const ref={task_id:task.id,lease_id:task.lease};
 assert.equal(run('task_uncertain',{...ref,result:'unknown'},h).state,'RECOVERY');
 assert.throws(()=>run('task_complete',{...ref,result:'late'},h));
 assert.equal(run('task_get',{task_id:c.id},h).state,'WAITING');
 assert.equal(run('task_claim',{},h).task,null);
 const encoded=encodeTaskResult({data:'a'.repeat(config.maxResult*2)});
 assert.ok(encoded.length<=config.maxResult);
 assert.equal(JSON.parse(encoded).truncated,true);
 assert.ok(encodeTaskResult("\u0000".repeat(config.maxResult*2)).length<=config.maxResult);
});
test('reconnect deduplicates operation across actors; only host may reconcile uncertain work',()=>{
 const {run}=fixture(),p={operation_id:'same-operation',prompt:'prepare'},another={id:'new-host',host:true};
 const old=run('task_publish',p,h);
 assert.equal(run('task_publish',p,another).id,old.id);
 assert.equal(run('task_publish',p,m).id,old.id);
 assert.throws(()=>run('task_publish',{...p,prompt:'different'},another));
 const {task}=run('task_claim',{},h),ref={task_id:task.id,lease_id:task.lease};
 run('task_uncertain',{...ref,result:'unknown'},h);
 const repair={task_id:task.id,resolution:'PENDING',result:'Verified no side effects'};
 assert.throws(()=>run('task_reconcile',repair,m));
 assert.ok(!collaborationTools(true,false).some(t=>t.name==='task_reconcile'));
 assert.throws(()=>run('task_reconcile',repair,another),/lease_still_active/);
 assert.equal(run('task_reconcile',repair,another,11+config.lease).state,'PENDING');
 const next=run('task_claim',{},another,12+config.lease).task;
 assert.notEqual(next.lease,task.lease);
 assert.equal(next.attempt,2);
 assert.throws(()=>run('task_complete',{...ref,result:'old'},h));
});
test('cancelling running work preserves uncertainty and blocks stale completion',()=>{
 const {run}=fixture();
 const parent=run('task_publish',{operation_id:'work',prompt:'write'});
 const child=run('task_publish',{operation_id:'after',prompt:'after',dependencies:parent.id});
 const {task}=run('task_claim',{},h);
 assert.equal(run('task_cancel',{task_id:task.id},h).state,'RECOVERY');
 assert.throws(()=>run('task_complete',{task_id:task.id,lease_id:task.lease,result:'late'},h));
 assert.equal(run('task_get',{task_id:child.id},h).state,'WAITING');
});
import {pluginMcp} from '../server/plugin-mcp.js';
import {hostRequest,boardRequest} from '../server/aci-service.js';
import {executeTask,encodeTaskResult} from '../aci.js';
import {CORE} from '../linkcore.js';
import {planCommand} from '../cli/cluster.mjs';
function fakeNamespace(){
 const spaces=new Map();
 return {idFromName:x=>x,get(id){
  if(!spaces.has(id)){
   let db=new Map(),lock=Promise.resolve();
   const storage={transaction(fn){
    const run=lock.then(async()=>{
     const next=structuredClone(db);
     const result=await fn({get:k=>Array.isArray(k)?new Map(k.filter(x=>next.has(x)).map(x=>[x,next.get(x)])):next.get(k),put:(k,v)=>next.set(k,v),delete:k=>next.delete(k)});
     db=next;return result;
    });
    lock=run.catch(()=>{});return run;
   }};
   spaces.set(id,{fetch:(url,init)=>boardRequest(storage,new Request(url,init))});
  }
  return spaces.get(id);
 }};
}
test('MCP / CLI → authorized active host → single claimant → result; no automatic L8',async()=>{
 const env={REMOTE_AGENT:fakeNamespace()},client=crypto.randomUUID(),grant=crypto.randomUUID();
 const c={role:"plugin_mcp",sub:"owner",jti:grant,scope:"root",permissions:["read","write","execute"]};
 let revoked=false;
 const sql=async parts=>parts[0].includes("cn_users")?[{developer:false,member:false,blocked:false}]:revoked?[]:[{permissions:c.permissions}];
 const request=(path,body)=>new Request("https://example.org"+path,{method:"POST",body:JSON.stringify(body)});
 const browser=(name,args={},extra={})=>hostRequest(request(config.path,{name,args,map:true,level:8,client,grant,scope:"a".repeat(64),...extra}),env,sql,{sub:c.sub});
 const mcp=(name,args={},extra={})=>pluginMcp(request(CORE.agentAPI.pluginMCP.apiPath,{name,arguments:args}),env,sql,{...c,...extra});
 assert.equal((await mcp("agent_trigger",{operation_id:"x",prompt:"x"})).status,409);
 assert.equal((await browser("connect")).status,200);
 assert.equal((await browser("connect",{},{client:crypto.randomUUID()})).status,409);
 assert.equal((await mcp("map_delete_node",{operation_id:"d",node_id:"r"})).status,403);
 assert.equal((await mcp("agent_status",{},{sub:"other"})).status,409);
 for(const op of ["agent_trigger","agent_set_level"]){
  const p={level:8,operation_id:"l8",...(op==="agent_trigger"?{prompt:"x"}:{})};
  assert.equal((await mcp(op,p)).status,409);
 }
 const prompt={operation_id:"paid",prompt:"summary"};
 assert.equal(planCommand(["aci","agent_trigger",JSON.stringify(prompt)]).args[0],"agent_trigger");
 const ids=await Promise.all(Array.from({length:8},async()=> (await (await mcp("agent_trigger",prompt)).json()).id));
 assert.equal(new Set(ids).size,1);
 const claims=await Promise.all(Array.from({length:8},async()=> (await (await browser("task_claim")).json()).task));
 assert.equal(claims.filter(Boolean).length,1);
 const task=claims.find(Boolean);
 const result=await executeTask(task,{level:()=>8,respond:(text,level)=>{assert.equal(level,7);return text}});
 assert.equal(result,"summary");
 const ref={task_id:task.id,lease_id:task.lease,result};
 assert.equal((await browser("task_complete",ref)).status,200);
 assert.equal((await (await mcp("task_result",{task_id:task.id})).json()).result,result);
 await mcp("agent_set_level",{operation_id:"lvl",level:4});
 const adjust=(await (await browser("task_claim")).json()).task;
 assert.equal(await executeTask(adjust,{setLevel:n=>n}),4);
 revoked=true;assert.equal((await browser("task_claim")).status,403);
});

test("MAP-only route reads MAP without paid Agent and cannot execute old paid work",async()=>{
 const env={REMOTE_AGENT:fakeNamespace()},client=crypto.randomUUID(),grant=crypto.randomUUID();
 const c={role:"plugin_mcp",sub:"owner",jti:grant,scope:"root",permissions:["read","execute"]};
 const sql=async parts=>parts[0].includes("cn_users")?[{developer:false,member:false,blocked:false}]:[{permissions:c.permissions}];
 const request=(path,body)=>new Request("https://example.org"+path,{method:"POST",body:JSON.stringify(body)});
 const host=(name,args={},extra={})=>hostRequest(request(config.path,{name,args,map:true,mapOnly:true,level:7,client,grant,scope:"b".repeat(64),...extra}),env,sql,{sub:c.sub});
 const mcp=(name,args={})=>pluginMcp(request(CORE.agentAPI.pluginMCP.apiPath,{name,arguments:args}),env,sql,c);
 assert.equal((await mcp("map_info",{operation_id:"before"})).status,409);
 assert.equal((await host("connect")).status,200);
 assert.equal((await (await mcp("agent_status")).json()).mapOnly,true);
 const q=await (await mcp("map_info",{operation_id:"read"})).json();
 const {task}=await (await host("task_claim")).json();assert.equal(task.id,q.id);
 assert.equal((await host("task_complete",{task_id:task.id,lease_id:task.lease,result:"map"})).status,200);
 assert.equal((await (await mcp("task_result",{task_id:task.id})).json()).result,"map");
 assert.equal((await mcp("map_create_node",{operation_id:"write",parent_id:"r",name:"x"})).status,403);
 assert.equal((await host("connect",{},{mapOnly:false})).status,403);
 assert.equal((await host("agent_status",{},{mapOnly:false})).status,403);
 const {board,run}=fixture();board.map=true;
 const old=run("agent_trigger",{operation_id:"old",prompt:"paid"});board.mapOnly=true;
 assert.throws(()=>run("agent_trigger",{operation_id:"new",prompt:"paid"}),/collaboration_required/);
 assert.throws(()=>run("agent_set_level",{operation_id:"level",level:7}),/collaboration_required/);
 assert.throws(()=>run("task_publish",{operation_id:"work",prompt:"paid"}),/collaboration_required/);
 assert.equal(run("task_claim",{},h).task,null);assert.equal(run("task_get",{task_id:old.id}).state,"PENDING");
});

test("MAP claim lane serializes mutations and safely requeues unstarted work",()=>{
 const {board,run}=fixture();board.map=true;board.mapOnly=true;
 const first=run("map_rename_node",{operation_id:"rename",node_id:"r",name:"updated"});
 const second=run("map_get_node",{operation_id:"read",node_id:"r"});
 const {task}=run("task_claim",{},h);assert.equal(task.id,first.id);
 assert.equal(run("task_claim",{},h).task,null);
 assert.equal(run("task_release",{task_id:task.id,lease_id:task.lease},h).state,"PENDING");
 const retry=run("task_claim",{},h).task;assert.equal(retry.id,first.id);assert.notEqual(retry.lease,task.lease);
 run("task_complete",{task_id:retry.id,lease_id:retry.lease,result:"ok"},h);
 assert.equal(run("task_claim",{},h).task.id,second.id);
});
test("claim filters MAP operations by host permissions rather than blocking the queue",()=>{
 const {board,run}=fixture();board.map=true;board.mapOnly=true;
 run("map_delete_node",{operation_id:"delete",node_id:"r"});
 const read=run("map_info",{operation_id:"read"});
 assert.equal(run("task_claim",{}, {...h,permissions:["read","execute"]}).task.id,read.id);
});
