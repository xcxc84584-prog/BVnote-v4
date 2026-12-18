import test from "node:test";
import assert from "node:assert/strict";
import {IDBFactory} from "fake-indexeddb";
import {openProStorage} from "../Plugins/Pro/storage.js";
import {createProPlugin} from "../Plugins/Pro/index.js";
import {openProLinker} from "../linker/pro.js";
import {routeProStorage} from "../linker/pro-server.js";
import {snapshotPS,validOperation} from "../Plugins/Pro/contract.js";
const uuid=()=>crypto.randomUUID(),workspace=uuid();
const node=(id=uuid(),name="note")=>({id,parent:null,kind:"document",name,metadata:{},deleted:false});
test("atomic IndexedDB write and durable queue survive reopen, isolate owner",async()=>{
 const factory=new IDBFactory();const opts={factory,owner:"A",workspace};let s=await openProStorage(opts);const n=node();
 await s.commit(n,{expectedRevision:0,type:"CREATE"});s.close();s=await openProStorage(opts);
 assert.equal((await s.read(n.id)).revision,1);assert.equal((await s.batch()).length,1);
 const other=await openProStorage({...opts,owner:"B"});assert.equal(await other.read(n.id),undefined);assert.deepEqual(await other.batch(),[]);
 s.close();other.close();
});
test("remote fetch cannot overwrite pending data; ack never clears newer edits",async()=>{
 const s=await openProStorage({factory:new IDBFactory(),owner:"A",workspace});const n=node();
 await s.commit(n,{expectedRevision:0,type:"CREATE"});const [first]=await s.batch();
 await s.commit({...n,name:"edited"},{expectedRevision:1,type:"UPDATE"});
 assert.equal((await s.mergeRemote({...n,name:"remote",revision:4})).name,"edited");
 await s.settle(first,{operationId:first.operationId,status:"ack",revision:1});
 assert.equal((await s.read(n.id)).pending,true);
 const [second]=await s.batch();await s.settle(second,{operationId:second.operationId,status:"ack",revision:2});
 assert.equal((await s.read(n.id)).pending,false);assert.equal((await s.read(n.id)).name,"edited");s.close();
});
test("conflict persists and blocks overwrite while retaining the outbox",async()=>{
 const s=await openProStorage({factory:new IDBFactory(),owner:"A",workspace});const n=node();
 await s.commit(n,{expectedRevision:0,type:"CREATE"});const [op]=await s.batch();
 await s.settle(op,{operationId:op.operationId,status:"conflict",revision:7,reason:"revision_conflict"});
 assert.equal((await s.read(n.id)).conflict,true);
 assert.equal((await s.batch()).length,1);
 await assert.rejects(s.commit({...n,name:"another"},{expectedRevision:1,type:"UPDATE"}),/unresolved_conflict/);s.close();
});
test("write resolves independently of cloud; explicit sync reports real acknowledged progress",async()=>{
 let release;const events=[];const n=node();let entered=false;let sent;
 const p=await createProPlugin({owner:"A",deviceId:uuid(),authorized:()=>true,delay:100000,
 storeFactory:o=>openProStorage({...o,factory:new IDBFactory()}),notify:v=>events.push(v),
 request:async(op,b)=>{if(op==="init")return {workspace};if(op==="push"){entered=true;sent=b.operations;await new Promise(r=>release=r);return {results:sent.map(x=>({operationId:x.operationId,status:"ack",revision:x.baseRevision+1}))}}throw Error("unexpected") }});
 try{await p.write(n,{expectedRevision:0,type:"CREATE"});assert.equal(entered,false);const promise=p.sync();while(!entered)await new Promise(r=>setImmediate(r));assert.equal((await p.read(n.id)).pending,true);release();await promise;assert.equal((await p.read(n.id)).pending,false);assert.ok(events.some(e=>e.state==="uploading"&&e.done===1));}finally{p.close()}
});
test("only requested object is retrieved, parallel reads deduplicated",async()=>{
 let gets=0;const n=node();const plugin=await createProPlugin({owner:"A",deviceId:uuid(),authorized:()=>true,delay:100000,storeFactory:o=>openProStorage({...o,factory:new IDBFactory()}),request:async(op,b)=>{if(op==="init")return {workspace};if(op==="get"){gets++;assert.equal(b.id,n.id);return {node:{...n,revision:1}}}throw Error("unexpected")}});
 try{const both=await Promise.all([plugin.read(n.id),plugin.read(n.id)]);assert.equal(both[0].name,n.name);assert.equal(gets,1);await plugin.read(n.id);assert.equal(gets,1);}finally{plugin.close()}
});
test("Linker rejects non-member, membership revocation, and unknown commands",async()=>{
 const opts={owner:"A",deviceId:uuid(),request:async()=>({workspace}),storeFactory:o=>openProStorage({...o,factory:new IDBFactory()})};
 await assert.rejects(openProLinker({...opts,account:()=>({sub:"A",member:false})}),/member_required/);
 let account={sub:"A",member:true};const l=await openProLinker({...opts,account:()=>account});
 try{await assert.rejects(l.request("UNKNOWN"),/unsupported/);account={sub:"A",member:false};await assert.rejects(l.request("PRO.READ",{id:uuid()}),/member_required/);}finally{await l.request("PRO.SHUTDOWN")}
});
test("server linker never connects for visitor, nonmember or feature-off",async()=>{
 const req=new Request("https://example.test/user/pro-storage/init",{method:"POST",body:"{}"});let calls=0;
 const opts={owner:{role:"user",sub:"a"},access:async()=>({member:false}),databaseUrl:"unused",enabled:true,connect:()=>{calls++;throw Error("should not connect")}};
 assert.equal((await routeProStorage(req,opts)).status,403);
 assert.equal((await routeProStorage(req,{...opts,owner:{role:"visitor",sub:"a"}})).status,401);
 assert.equal((await routeProStorage(req,{...opts,enabled:false,access:async()=>({member:true})})).status,503);assert.equal(calls,0);
});
test("PS location snapshot separates virtual storage and actual directory",()=>{
 const src={id:"repo",name:"Chat A",path:"Project/Chat A",type:"CHAT"};const s=snapshotPS({scope:src,workingDirectory:"C:/test"});src.name="renamed";
 assert.equal(s.executionLocation.name,"Chat A");assert.equal(s.storageLocation,"Pro Cloud Storage");assert.equal(s.workingDirectory,"C:/test");assert.equal(snapshotPS().executionLocation,null);
});
test("invalid operations rejected",()=>{assert.equal(validOperation({operationId:uuid(),baseRevision:0,type:"CREATE",node:{...node(),deleted:true}}),false)});
test("paged lists cache only requested metadata, preserve local overlay and survive offline after reopen",async()=>{
 const factory=new IDBFactory(),n=node(),local=node(),remote={...n,revision:1};let calls=0,offline=false;
 const opts={owner:"A",deviceId:uuid(),authorized:()=>true,delay:100000,storeFactory:o=>openProStorage({...o,factory}),request:async(op,b)=>{if(op==="init")return {workspace};if(op==="list"){calls++;assert.equal(b.parent,null);if(offline)throw Error("offline");return {nodes:[remote],cursor:null}}if(op==="push")return {results:b.operations.map(x=>({operationId:x.operationId,status:"ack",revision:x.baseRevision+1}))};throw Error("unexpected")}};
 let p=await createProPlugin(opts);
 try{assert.equal((await p.list(null)).source,"cloud");await p.write(local,{expectedRevision:0,type:"CREATE"});assert.equal((await p.list(null)).nodes.length,2);await p.sync();assert.equal((await p.list(null)).nodes.length,2);assert.equal(calls,1)}finally{p.close()}
 offline=true;p=await createProPlugin(opts);
 try{const res=await p.list(null);assert.equal(res.source,"stale-cache");assert.equal(res.nodes.length,2);assert.equal(calls,2)}finally{p.close()}
});
test("virtual FS writes atomically, supports seek/truncate, abort and on-demand file reads",async()=>{
 const {openProFilesystem}=await import("../linker/pro.js");const factory=new IDBFactory(),uploads=[];
 let listCalls=0;
 const fs=await openProFilesystem({owner:"A",deviceId:uuid(),account:()=>({sub:"A",member:true}),storeFactory:o=>openProStorage({...o,factory}),
 request:async(op,b)=>{if(op==="init")return {workspace};if(op==="list"){listCalls++;return {nodes:[],cursor:null}}if(op==="stage"){uploads.push(b);return {ack:true}}if(op==="push")return {results:b.operations.map(x=>({operationId:x.operationId,status:"ack",revision:x.baseRevision+1}))};throw Error("unexpected "+op)}});
 try{
  const dir=await fs.root.getDirectoryHandle("repo",{create:true});
  await dir.writeFileContent("note.md","hello");const f=await dir.getFileHandle("note.md");
  assert.equal(await (await f.getFile()).text(),"hello");
  let w=await f.createWritable({keepExistingData:true});await w.seek(1);await w.write("A");await w.truncate(3);await w.close();
  assert.equal(await (await f.getFile()).text(),"hAl");
  w=await f.createWritable();await w.write("discard");await w.abort();assert.equal(await (await f.getFile()).text(),"hAl");
  assert.equal(uploads.length,0);await fs.link.request("PRO.SYNC");assert.equal(uploads.length,2);assert.equal(listCalls,2);
  await assert.rejects(dir.getDirectoryHandle("note.md"),{name:"TypeMismatchError"});
  await assert.rejects(fs.root.removeEntry("repo"),{name:"InvalidModificationError"});
 }finally{await fs.dispose()}
});
test("file chunk restart retries persisted bytes and download validates digest",async()=>{
 const {sha256,encodeChunk}=await import("../Plugins/Pro/file-contract.js");const factory=new IDBFactory(),n=node(),blob=new Blob(["remote"],{type:"text/plain"}),hash=await sha256(blob);
 const remote={...n,metadata:{fsType:"file",file:{revision:1,bytes:blob.size,count:1,hash,mime:blob.type,modified:1}},revision:1};
 let calls=0;const opts={owner:"A",deviceId:uuid(),authorized:()=>true,delay:100000,storeFactory:o=>openProStorage({...o,factory}),request:async(op)=>{if(op==="init")return {workspace};if(op==="get")return {node:remote};if(op==="chunk"){calls++;return {content:await encodeChunk(blob),hash}}throw Error("unexpected")}};
 let p=await createProPlugin(opts);try{assert.equal(await (await p.readFile(await p.read(n.id))).text(),"remote")}finally{p.close()}
 p=await createProPlugin(opts);try{assert.equal(await (await p.readFile(await p.read(n.id))).text(),"remote");assert.equal(calls,1)}finally{p.close()}
});

test("API-key agent scope, permissions, and revision protect IndexedDB write",async()=>{
 const {openProFilesystem}=await import("../linker/pro.js");
 const fs=await openProFilesystem({owner:"A",deviceId:uuid(),account:()=>({sub:"A",member:true}),storeFactory:o=>openProStorage({...o,factory:new IDBFactory()}),request:async(op)=>op==="init"?{workspace}:{nodes:[],cursor:null}});
 try{
  const dir=await fs.root.getDirectoryHandle("allowed",{create:true}),other=await fs.root.getDirectoryHandle("other",{create:true});
  const a=await dir.getFileHandle("a.txt",{create:true}),b=await other.getFileHandle("b.txt",{create:true});
  let active=true,write=false;
  const agent=await fs.agentSession({scope:dir.id,active:()=>active,authorize:async({right})=>right==="read"||write});
  assert.equal((await agent.list()).nodes[0].id,a.id);
  await assert.rejects(agent.read(b.id),/scope_denied/);
  await assert.rejects(agent.replace(a.id,new Blob(["agent"]),1),/permission_denied/);
  write=true;
  await agent.replace(a.id,new Blob(["agent"]),1);
  assert.equal(await (await a.getFile()).text(),"agent");
  await assert.rejects(agent.replace(a.id,new Blob(["old"]),1),/revision_conflict/);
  active=false;await assert.rejects(agent.read(a.id),/scope_expired/);
 }finally{await fs.dispose()}
});
test("Pro MCP rejects Basic credentials and never opens DB for disabled or nonmember",async()=>{
 const {routeProAgent}=await import("../linker/pro-server.js");
 const request=new Request("https://example.test/mcp/pro",{method:"POST",body:"{}"});
 let connects=0;
 const opts={access:async()=>({member:true}),enabled:true,databaseUrl:"pro-only",connect:()=>{connects++;throw Error("unexpected")}};
 for(const role of ["agent_storage","plugin_mcp","user","visitor"]){
  const res=await routeProAgent(request,{...opts,principal:{sub:"A",role}});assert.equal(res.status,401);
 }
 const principal={sub:"A",role:"pro_agent"};
 assert.equal((await routeProAgent(request,{...opts,principal,enabled:false})).status,503);
 assert.equal((await routeProAgent(request,{...opts,principal,access:async()=>({member:false})})).status,403);
 assert.equal(connects,0);
});

test("Pro MCP exposes only scoped read tools and never dispatches arbitrary writes",async()=>{
 const {handleProAgent}=await import("../Plugins/Pro/agent-server.js");
 const principal={sub:"A",role:"pro_agent",aud:"cluster-note:pro-mcp:v1",jti:uuid(),root:uuid()};
 let allowed=true,queries=[];
 const sql=(strings,...values)=>({query:strings.join("?"),values});
 sql.transaction=async statements=>{queries.push(...statements);return statements.map(q=>q.query.includes("AS allowed")?[{allowed}]:[])};
 const call=async(method,params)=>{const req=new Request("https://example.test/mcp/pro",{method:"POST",body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})});return handleProAgent(req,{principal,sql})};
 const catalog=await (await call("tools/list")).json();
 assert.deepEqual(catalog.result.tools.map(t=>t.name),["pro_list","pro_read_chunk"]);
 const denied=await (await call("tools/call",{name:"push",arguments:{}})).json();
 assert.equal(denied.result.isError,true);
 assert.equal(queries.some(q=>q.query.includes("INSERT")||q.query.includes("UPDATE")),false);
 allowed=false;assert.equal((await call("tools/list")).status,401);
});

test("download resumes verified chunks after closing and reopening IndexedDB",async()=>{
 const {CHUNK_BYTES,sha256,encodeChunk}=await import("../Plugins/Pro/file-contract.js");
 const factory=new IDBFactory(),blob=new Blob([new Uint8Array(CHUNK_BYTES+10).fill(3)]),file={revision:1,bytes:blob.size,count:2,hash:await sha256(blob),mime:"application/octet-stream",modified:0};
 const n={...node(),metadata:{fsType:"file",file},revision:1};let calls=[],fail=true;
 const opts={owner:"A",deviceId:uuid(),authorized:()=>true,delay:100000,storeFactory:o=>openProStorage({...o,factory}),request:async(op,b)=>{
  if(op==="init")return {workspace};
  if(op==="chunk"){calls.push(b.part);if(b.part===1&&fail)throw Error("offline");const chunk=blob.slice(b.part*CHUNK_BYTES,(b.part+1)*CHUNK_BYTES);return {content:await encodeChunk(chunk),hash:await sha256(chunk)}}throw Error("unexpected")
 }};
 let p=await createProPlugin(opts);await assert.rejects(p.readFile(n),/offline/);p.close();
 fail=false;p=await createProPlugin(opts);try{assert.equal(await sha256(await p.readFile(n)),file.hash);assert.deepEqual(calls,[0,1,1]);await p.readFile(n);assert.deepEqual(calls,[0,1,1])}finally{p.close()}
});

test("Pro terminal PS logs commit locally, retry independently and never copy Basic logs",async()=>{
 const factory=new IDBFactory(),id=uuid(),row={id,agentName:"Agent",createdAt:new Date().toISOString(),psRecord:{id,type:"powershell",storageLocation:"Pro Cloud Storage",state:"completed",ended:Date.now(),executionLocation:"Chat A",streams:[]}};
 const basic={...row,id:uuid(),psRecord:{...row.psRecord,storageLocation:"Basic"}};
 let attempts=0;const opts={owner:"A",deviceId:uuid(),authorized:()=>true,delay:100000,storeFactory:o=>openProStorage({...o,factory}),request:async(op,b)=>{if(op==="init")return {workspace};if(op==="ps_push"){attempts++;assert.deepEqual(b.rows,[row]);if(attempts===1)throw Error("offline");return {ids:[id]}}throw Error("unexpected")}};
 let p=await createProPlugin(opts);assert.equal(await p.archivePS([row,basic]),1);await assert.rejects(p.syncPS(),/offline/);p.close();
 p=await createProPlugin(opts);try{assert.equal(await p.archivePS([row]),0);await p.syncPS();await p.syncPS();assert.equal(attempts,2)}finally{p.close()}
});

test("multi-chunk upload restarts using the server's durable stage receipts",async()=>{
 const {CHUNK_BYTES}=await import("../Plugins/Pro/file-contract.js");const factory=new IDBFactory(),n={...node(),metadata:{fsType:"file"}},parts=new Set(),sent=[];
 let fail=true;const opts={owner:"A",deviceId:uuid(),authorized:()=>true,delay:100000,storeFactory:o=>openProStorage({...o,factory}),request:async(op,b)=>{
  if(op==="init")return {workspace,features:{resume:true}};
  if(op==="stage_status")return {parts:[...parts]};
  if(op==="stage"){sent.push(b.part);if(b.part===1&&fail)throw Error("offline");parts.add(b.part);return {ack:true}}
  if(op==="push")return {results:b.operations.map(o=>({operationId:o.operationId,status:"ack",revision:o.baseRevision+1}))};
  throw Error("unexpected")
 }};
 let p=await createProPlugin(opts);await p.writeFile(n,new Blob([new Uint8Array(CHUNK_BYTES+3)]),{expectedRevision:0,type:"CREATE"});await assert.rejects(p.sync(),/offline/);p.close();
 fail=false;p=await createProPlugin(opts);try{await p.sync();assert.deepEqual(sent,[0,1,1])}finally{p.close()}
});
