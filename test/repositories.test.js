import {transferEntries,transferWeight} from "../workspace-transfer.js";
import test from "node:test";import assert from "node:assert/strict";import {createRepository,listRepositories,normalizeRepository,moveBlock,saveRepositoryOrder,updateRepository,deleteRepositories,reconcileOrder,childRepositoryScope,workspaceDirectory,listChildRepositories} from "../repositories.js";import {CORE} from "../linkcore.js";
import {pool,structuralLock,structuralReadLock} from "../task-scheduler.js";
import {RepositoryTree,viewportRange} from "../repository-tree.js";
import {probeManagement,ensureWritePermission} from "../storage.js";
const missing=()=>Object.assign(new Error("missing"),{name:"NotFoundError"});
class File {kind="file";data=new Blob();async getFile(){return this.data}async createWritable(){return {write:async v=>{this.data=v instanceof Blob?v:new Blob([v])},close:async()=>{},abort:async()=>{}}}}
class Dir{kind="directory";children=new Map();async getDirectoryHandle(n,o={}){if(!this.children.has(n)){if(!o.create)throw missing();this.children.set(n,new Dir())}return this.children.get(n)}async getFileHandle(n,o={}){if(!this.children.has(n)){if(!o.create)throw missing();this.children.set(n,new File())}return this.children.get(n)}async *entries(){yield* this.children.entries()}async removeEntry(n,options={}){const h=this.children.get(n);if(!h)throw missing();if(h.kind==="directory"&&h.children.size&&!options.recursive)throw Object.assign(Error("not empty"),{name:"InvalidModificationError"});this.children.delete(n)}}
test("repository validation and owner isolation",async()=>{const root=new Dir();const f=await root.getFileHandle(CORE.storage.manifest,{create:true});const w=await f.createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();assert.deepEqual(await listRepositories(root,"A"),[]);assert.throws(()=>normalizeRepository({name:"  "}));await assert.rejects(()=>createRepository(root,"B",{name:"bad"}),/mismatch/);const a=await createRepository(root,"A",{name:" Course ",description:"Notes",icon:"book-open"});assert.equal(a.name,"Course");assert.equal((await listRepositories(root,"A"))[0].id,a.id);await assert.rejects(()=>listRepositories(root,"B"),/mismatch/);const b=await createRepository(root,"A",{name:"Image",avatar:new Blob(["test"],{type:"image/png"})});assert.equal((await listRepositories(root,"A")).find(x=>x.id===b.id).avatar.byteLength,4);assert.equal((await listRepositories(root,"A")).length,2)});

test("contiguous movement preserves internal order",()=>{const a=["A","B","C","D","E"];assert.deepEqual(moveBlock(a,["B","C"],0),["B","C","A","D","E"]);assert.deepEqual(moveBlock(a,["B","C"],3),["A","D","E","B","C"]);assert.throws(()=>moveBlock(a,["A","C"],0),/manageContinuous/);assert.deepEqual(reconcileOrder(["C","C","missing","A"],a),["C","A","B","D","E"])});
test("order persists across reload, edit, creation and deletion",async()=>{const root=new Dir(),f=await root.getFileHandle(CORE.storage.manifest,{create:true}),w=await f.createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();const a=await createRepository(root,"A",{name:"A"}),b=await createRepository(root,"A",{name:"B"}),c=await createRepository(root,"A",{name:"C"});await saveRepositoryOrder(root,"A",[c.id,a.id,b.id]);assert.deepEqual((await listRepositories(root,"A")).map(x=>x.id),[c.id,a.id,b.id]);await updateRepository(root,"A",a.id,{name:"Edited"});assert.deepEqual((await listRepositories(root,"A")).map(x=>x.id),[c.id,a.id,b.id]);const d=await createRepository(root,"A",{name:"D"});assert.deepEqual((await listRepositories(root,"A")).map(x=>x.id),[c.id,a.id,b.id,d.id]);await assert.rejects(()=>deleteRepositories(root,"B",[a.id]),/mismatch/);const result=await deleteRepositories(root,"A",[a.id,d.id]);assert.deepEqual(result.deleted,[a.id,d.id]);assert.equal(result.orderSaved,true);assert.deepEqual((await listRepositories(root,"A")).map(x=>x.id),[c.id,b.id])});

test("bounded pool isolates failures and preserves result order",async()=>{let active=0,peak=0;const result=await pool([1,2,3,4,5,6],4,async n=>{active++;peak=Math.max(peak,active);try{await new Promise(r=>setTimeout(r,5));if(n===3)throw Error("failure");return n}finally{active--}});assert.equal(peak,4);assert.equal(result[2].status,"rejected");assert.equal(result[5].value,6)});
test("structural writes are serialized",async()=>{const order=[];await Promise.all([structuralLock(async()=>{order.push(1);await new Promise(r=>setTimeout(r,5));order.push(2)}),structuralLock(async()=>order.push(3))]);assert.deepEqual(order,[1,2,3])});
test("partial delete exposes actual error and preserves remaining order",async()=>{const root=new Dir(),f=await root.getFileHandle(CORE.storage.manifest,{create:true}),w=await f.createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();const a=await createRepository(root,"A",{name:"A"}),b=await createRepository(root,"A",{name:"B"});const base=await root.getDirectoryHandle(CORE.repositories.directory),original=base.removeEntry.bind(base);base.removeEntry=async id=>{if(id===a.id)throw Object.assign(Error("denied"),{name:"NotAllowedError"});return original(id)};const result=await deleteRepositories(root,"A",[a.id,b.id]);assert.deepEqual(result.deleted,[]);assert.deepEqual(result.failed,[a.id,b.id]);assert.equal(result.errors[1].code,"delete_skipped_after_failure");assert.equal(result.errors[0].code,"NotAllowedError");assert.equal(result.orderSaved,true);assert.deepEqual((await listRepositories(root,"A")).map(x=>x.id),[a.id,b.id]);const order=JSON.parse(await (await (await base.getFileHandle(CORE.repositories.order)).getFile()).text());assert.equal(order.schema,2);assert.ok(order.revision>0)});

test("tree block movement and window range",()=>{const t=new RepositoryTree(Array.from({length:1000},(_,id)=>({id})));assert.deepEqual(t.range(20,23).map(r=>r.id),[20,21,22]);t.move(20,3,40);assert.deepEqual(t.range(40,43).map(r=>r.id),[20,21,22]);t.update({id:21,name:"changed"});assert.equal(t.get(21).name,"changed");assert.equal(t.removeAt(41).id,21);assert.equal(t.length,999);assert.deepEqual(viewportRange(1000,820,640,82,3),[7,21])});
test("permission recovery and isolated probe",async()=>{const root=new Dir();let granted=false;root.queryPermission=async()=>granted?"granted":"prompt";root.requestPermission=async()=>{granted=true;return "granted"};await ensureWritePermission(root);assert.equal(granted,true);const result=await probeManagement(root);assert.equal(result.deleteDirectory,true);assert.equal(result.update,true);assert.equal((await root.getDirectoryHandle(CORE.repositories.directory)).children.size,0)});
test("local move journal survives reload and membership checkpoint",async()=>{const root=new Dir(),f=await root.getFileHandle(CORE.storage.manifest,{create:true}),w=await f.createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();const a=await createRepository(root,"A",{name:"A"}),b=await createRepository(root,"A",{name:"B"}),c=await createRepository(root,"A",{name:"C"});const old=[a.id,b.id,c.id],next=[b.id,c.id,a.id];await saveRepositoryOrder(root,"A",next,old,{from:0,count:1,to:2});assert.deepEqual((await listRepositories(root,"A",false)).map(r=>r.id),next);await assert.rejects(()=>saveRepositoryOrder(root,"A",next,old,{from:0,count:1,to:2}),/manageOrderChanged/);await deleteRepositories(root,"A",[c.id]);assert.deepEqual((await listRepositories(root,"A")).map(r=>r.id),[b.id,a.id])});
test("manual deletion never calls native recursive deletion",async()=>{const root=new Dir(),f=await root.getFileHandle(CORE.storage.manifest,{create:true}),w=await f.createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();const a=await createRepository(root,"A",{name:"A"});const base=await root.getDirectoryHandle(CORE.repositories.directory),original=base.removeEntry.bind(base);base.removeEntry=async(id,options)=>{assert.notEqual(options?.recursive,true);return original(id)};const result=await deleteRepositories(root,"A",[a.id]);assert.deepEqual(result.deleted,[a.id]);assert.deepEqual(result.methods,["guarded_local"]);assert.equal(result.orderSaved,true)});

test("coalesced reorder persists and rejects stale expected order",async()=>{const root=new Dir(),f=await root.getFileHandle(CORE.storage.manifest,{create:true}),w=await f.createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();const a=await createRepository(root,"A",{name:"A"}),b=await createRepository(root,"A",{name:"B"}),c=await createRepository(root,"A",{name:"C"});const old=[a.id,b.id,c.id],next=[c.id,b.id,a.id];await saveRepositoryOrder(root,"A",next,old);assert.deepEqual((await listRepositories(root,"A")).map(r=>r.id),next);await assert.rejects(()=>saveRepositoryOrder(root,"A",old,old),/manageOrderChanged/)});

test("nested manual deletion preserves unrelated repository and logs phases",async()=>{const root=new Dir(),f=await root.getFileHandle(CORE.storage.manifest,{create:true}),w=await f.createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();const a=await createRepository(root,"A",{name:"A",avatar:new Blob(["x"],{type:"image/png"})}),b=await createRepository(root,"A",{name:"B"});const base=await root.getDirectoryHandle(CORE.repositories.directory),dir=await base.getDirectoryHandle(a.id),files=await dir.getDirectoryHandle(CORE.repositories.files),nested=await files.getDirectoryHandle("nested",{create:true});await nested.getFileHandle("note.txt",{create:true});const result=await deleteRepositories(root,"A",[a.id]);assert.deepEqual(result.deleted,[a.id]);assert.deepEqual(result.failed,[]);assert.ok(result.traces[0].some(x=>x.stage==="guarded_local_delete"&&x.ok));assert.ok(!result.traces[0].some(x=>x.stage==="native_recursive_delete"));assert.deepEqual((await listRepositories(root,"A")).map(x=>x.id),[b.id])});
test("denied child removal keeps manifest and reports original error name",async()=>{const root=new Dir(),f=await root.getFileHandle(CORE.storage.manifest,{create:true}),w=await f.createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();const a=await createRepository(root,"A",{name:"A"});const base=await root.getDirectoryHandle(CORE.repositories.directory),dir=await base.getDirectoryHandle(a.id);dir.removeEntry=async()=>{throw Object.assign(Error("provider failure"),{name:"ProviderError"})};const result=await deleteRepositories(root,"A",[a.id]);assert.deepEqual(result.deleted,[]);assert.deepEqual(result.failed,[a.id]);assert.equal(result.errors[0].stage,"guarded_local_delete");assert.ok(result.traces[0].some(x=>x.rawName==="ProviderError"));assert.ok(await dir.getFileHandle(CORE.repositories.manifest));assert.equal((await listRepositories(root,"A")).length,1)});

test("child repositories isolate ownership, membership, order and deletion",async()=>{const root=new Dir(),f=await root.getFileHandle(CORE.storage.manifest,{create:true}),w=await f.createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();const a=await createRepository(root,"A",{name:"Parent"}),b=await createRepository(root,"A",{name:"Sibling"});const scope=await childRepositoryScope(root,"A",a.id);assert.deepEqual(await listRepositories(scope,"A"),[]);const x=await createRepository(scope,"A",{name:"Child"}),y=await createRepository(scope,"A",{name:"Other"});await assert.rejects(()=>listRepositories(scope,"B"),/mismatch/);await assert.rejects(()=>workspaceDirectory(scope,"A",b.id));const deep=await childRepositoryScope(scope,"A",x.id);const z=await createRepository(deep,"A",{name:"Grandchild"});const deeper=await childRepositoryScope(deep,"A",z.id);const zz=await createRepository(deeper,"A",{name:"Great-grandchild"});assert.deepEqual((await listRepositories(deeper,"A")).map(r=>r.id),[zz.id]);await assert.rejects(()=>listRepositories(deeper,"B"),/mismatch/);await saveRepositoryOrder(scope,"A",[y.id,x.id]);assert.deepEqual((await listRepositories(scope,"A")).map(r=>r.id),[y.id,x.id]);await updateRepository(scope,"A",x.id,{name:"Edited"});assert.equal((await listRepositories(scope,"A")).find(r=>r.id===x.id).name,"Edited");assert.deepEqual((await listRepositories(root,"A")).map(r=>r.id),[a.id,b.id]);assert.deepEqual((await deleteRepositories(scope,"A",[y.id])).deleted,[y.id]);assert.ok(await workspaceDirectory(scope,"A",x.id));assert.deepEqual((await deleteRepositories(root,"A",[a.id])).deleted,[a.id]);await assert.rejects(()=>listRepositories(scope,"A"));assert.deepEqual((await listRepositories(root,"A")).map(r=>r.id),[b.id])});

test("verified pack preserves source on destination conflict and moves successful files",async()=>{const root=new Dir(),src=new Dir(),dst=new Dir(),entries=await src.getDirectoryHandle(CORE.workspace.entries,{create:true}),files=await src.getDirectoryHandle(CORE.repositories.files,{create:true}),destEntries=await dst.getDirectoryHandle(CORE.workspace.entries,{create:true});const a={id:crypto.randomUUID(),schema:CORE.workspace.schema,kind:"file",createdAt:new Date().toISOString(),pinned:true,name:"test.txt",mime:"text/plain",size:3},b={id:crypto.randomUUID(),schema:CORE.workspace.schema,kind:"text",createdAt:new Date().toISOString(),pinned:false,text:"keep"};async function write(d,n,v){const w=await (await d.getFileHandle(n,{create:true})).createWritable();await w.write(v);await w.close()}await write(entries,a.id+".json",JSON.stringify(a));await write(files,a.id,"abc");await write(entries,b.id+".json",JSON.stringify(b));await write(destEntries,b.id+".json","conflict");const removed=[];const result=await transferEntries({source:src,sourceEntries:entries,sourceFiles:files,destination:dst,rows:[a,b],onRemoved:r=>removed.push(r.id)});assert.deepEqual(result.moved,[a.id]);assert.deepEqual(result.failed,[b.id]);assert.deepEqual(removed,[a.id]);assert.ok(entries.children.has(b.id+".json"));assert.ok(!entries.children.has(a.id+".json"));assert.ok(!files.children.has(a.id));assert.equal(await (await (await (await dst.getDirectoryHandle(CORE.repositories.files)).getFileHandle(a.id)).getFile()).text(),"abc");assert.equal(await (await (await destEntries.getFileHandle(a.id+".json")).getFile()).text(),JSON.stringify(a));assert.equal(result.indexUpdated,false);assert.ok(dst.children.has(CORE.workspace.indexDirty));assert.equal(await (await (await destEntries.getFileHandle(b.id+".json")).getFile()).text(),"conflict");});

test("pack preserves chronological order and tie-break across existing destination entries",async()=>{const src=new Dir(),dst=new Dir(),se=await src.getDirectoryHandle(CORE.workspace.entries,{create:true}),sf=await src.getDirectoryHandle(CORE.repositories.files,{create:true}),de=await dst.getDirectoryHandle(CORE.workspace.entries,{create:true});const row=(id,time)=>({id:id.toString().padStart(8,"0")+"-0000-4000-8000-000000000000",schema:CORE.workspace.schema,kind:"text",createdAt:time,pinned:false,text:String(id)});const a=row(1,"2026-11-30T00:00:00.000Z"),b=row(2,a.createdAt),c=row(3,"2026-11-30T01:00:00.000Z"),d=row(4,"2026-11-30T02:00:00.000Z");async function put(dir,r){const w=await (await dir.getFileHandle(r.id+".json",{create:true})).createWritable();await w.write(JSON.stringify(r));await w.close()}for(const r of [d,b,a])await put(se,r);await put(de,c);const events=[];const result=await transferEntries({source:src,sourceEntries:se,sourceFiles:sf,destination:dst,rows:[d,b,a],onProgress:p=>events.push(p)});assert.deepEqual(result.moved,[a.id,b.id,d.id]);assert.equal(result.indexUpdated,true);const {readIndex}=await import("../workspace-index.js");assert.deepEqual((await readIndex(dst,de)).rows.map(r=>r.id),[a.id,b.id,c.id,d.id]);assert.ok(events.every((p,i)=>p.percent<100&&(!i||p.percent>=events[i-1].percent)));assert.equal(events.at(-1).phase,"packIndex");assert.equal(events.at(-1).processed,3);assert.ok(transferWeight(a)>0)});

test("cold child listing verifies ancestry once and never repairs order on read",async()=>{const root=new Dir(),f=await root.getFileHandle(CORE.storage.manifest,{create:true}),w=await f.createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();const a=await createRepository(root,"A",{name:"Parent"}),scope=await childRepositoryScope(root,"A",a.id),b=await createRepository(scope,"A",{name:"Child"});const parent=await workspaceDirectory(root,"A",a.id),base=await parent.getDirectoryHandle(CORE.repositories.directory);await base.removeEntry(CORE.repositories.order);let rootReads=0,orderReads=0;const getRoot=root.getFileHandle.bind(root),getBase=base.getFileHandle.bind(base);root.getFileHandle=async(n,o)=>{if(n===CORE.storage.manifest)rootReads++;return getRoot(n,o)};base.getFileHandle=async(n,o)=>{if(n===CORE.repositories.order)orderReads++;return getBase(n,o)};const result=await listChildRepositories(root,"A",a.id);assert.deepEqual(result.rows.map(r=>r.id),[b.id]);assert.equal(rootReads,1);assert.equal(orderReads,1);assert.equal(base.children.has(CORE.repositories.order),false);assert.ok(result.timing.totalMs>=0);await assert.rejects(()=>listChildRepositories(root,"B",a.id),/mismatch/);});

test("branch reads overlap; queued writer excludes later readers",async()=>{let release;const gate=new Promise(r=>release=r),events=[];const a=structuralReadLock(async()=>{events.push("a");await gate;events.push("a-end")}),b=structuralReadLock(async()=>{events.push("b");await gate;events.push("b-end")}),w=structuralLock(async()=>events.push("writer")),c=structuralReadLock(async()=>events.push("c"));await new Promise(r=>setTimeout(r,0));assert.deepEqual(events,["a","b"]);release();await Promise.all([a,b,w,c]);assert.deepEqual(events,["a","b","a-end","b-end","writer","c"])});
test("failed reader releases structural gate",async()=>{await assert.rejects(structuralReadLock(()=>{throw Error("read failed")}),/read failed/);assert.equal(await structuralLock(()=>42),42)});

test("independent child branches may read concurrently without writes",async()=>{const root=new Dir(),w=await (await root.getFileHandle(CORE.storage.manifest,{create:true})).createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();const a=await createRepository(root,"A",{name:"A"}),b=await createRepository(root,"A",{name:"B"});let active=0,peak=0;const get=root.getFileHandle.bind(root);root.getFileHandle=async(...args)=>{active++;peak=Math.max(peak,active);try{await new Promise(r=>setTimeout(r,5));return await get(...args)}finally{active--}};await Promise.all([listChildRepositories(root,"A",a.id),listChildRepositories(root,"A",b.id)]);assert.equal(peak,2)});

test("verified callback precedes scan and unverified owners never receive snapshots",async()=>{const root=new Dir(),w=await (await root.getFileHandle(CORE.storage.manifest,{create:true})).createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();const a=await createRepository(root,"A",{name:"Parent"}),scope=await childRepositoryScope(root,"A",a.id),b=await createRepository(scope,"A",{name:"Child"});const events=[];await listChildRepositories(root,"A",a.id,undefined,async target=>{assert.ok(target);events.push("verified")},(target,rows)=>{assert.equal(rows[0].id,b.id);events.push("scanned")});assert.deepEqual(events,["verified","scanned"]);await assert.rejects(()=>listChildRepositories(root,"B",a.id,undefined,()=>events.push("bad")),/mismatch/);assert.deepEqual(events,["verified","scanned"])});

test("moving sibling Chat and Map repositories preserves manifests, attachments, order and nested IDs",async()=>{
 const {moveRepositoriesInto}=await import("../repositories.js");
 const root=new Dir();const w=await (await root.getFileHandle(CORE.storage.manifest,{create:true})).createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();
 const parent=await createRepository(root,"A",{name:"Destination"}),chat=await createRepository(root,"A",{name:"Chat"}),map=await createRepository(root,"A",{name:"Map",repositoryType:"Map"});
 const nested=await childRepositoryScope(root,"A",chat.id),kid=await createRepository(nested,"A",{name:"Nested"});
 const d=await workspaceDirectory(root,"A",map.id),f=await d.getFileHandle("attachment.bin",{create:true}),writer=await f.createWritable();await writer.write(new Uint8Array([1,2,3]));await writer.close();
 const target=await childRepositoryScope(root,"A",parent.id),existing=await createRepository(target,"A",{name:"Existing"});
 const events=[];await moveRepositoriesInto(root,"A",parent.id,[map.id,chat.id],{onProgress:p=>events.push(p)});
 assert.deepEqual((await listRepositories(root,"A")).map(r=>r.id),[parent.id]);
 const result=await listRepositories(target,"A");assert.deepEqual(result.map(r=>r.id),[existing.id,chat.id,map.id]);assert.equal(result.at(-1).repositoryType,"Map");
 const moved=await workspaceDirectory(target,"A",map.id);assert.deepEqual(new Uint8Array(await (await (await moved.getFileHandle("attachment.bin")).getFile()).arrayBuffer()),new Uint8Array([1,2,3]));
 assert.equal((await listRepositories(await childRepositoryScope(target,"A",chat.id),"A"))[0].id,kid.id);
 assert.equal(events.at(-1).done,2);
});
test("cancelling repository relocation rolls back all moved siblings",async()=>{
 const {moveRepositoriesInto}=await import("../repositories.js");
 const root=new Dir();const w=await (await root.getFileHandle(CORE.storage.manifest,{create:true})).createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();
 const parent=await createRepository(root,"A",{name:"P"}),a=await createRepository(root,"A",{name:"A"}),b=await createRepository(root,"A",{name:"B"});
 const abort=new AbortController(),events=[];
 await assert.rejects(()=>moveRepositoriesInto(root,"A",parent.id,[a.id,b.id],{signal:abort.signal,onProgress:p=>{events.push(p);if(p.phase==="moving"&&p.done===1)abort.abort()}}),{name:"AbortError"});
 assert.deepEqual((await listRepositories(root,"A")).map(r=>r.id),[parent.id,a.id,b.id]);assert.deepEqual(await listRepositories(await childRepositoryScope(root,"A",parent.id),"A"),[]);
 assert.equal(events.at(-1).phase,"rollback");assert.equal(events.at(-1).done,0);
});
test("repository relocation rejects self, map destination and foreign owner",async()=>{
 const {moveRepositoriesInto}=await import("../repositories.js");
 const root=new Dir();const w=await (await root.getFileHandle(CORE.storage.manifest,{create:true})).createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();
 const a=await createRepository(root,"A",{name:"A"}),m=await createRepository(root,"A",{name:"M",repositoryType:"Map"});
 await assert.rejects(()=>moveRepositoriesInto(root,"A",a.id,[a.id]),/repoInvalid/);
 await assert.rejects(()=>moveRepositoriesInto(root,"A",m.id,[a.id]),/repoInvalid/);
 await assert.rejects(()=>moveRepositoriesInto(root,"B",a.id,[m.id]),/mismatch/);
});

test("interrupted verified relocation restores bytes and order on reload",async()=>{
 const {recoverRepositoryMoves}=await import("../repositories.js");
 const root=new Dir(),write=async(dir,name,value)=>{const w=await (await dir.getFileHandle(name,{create:true})).createWritable();await w.write(value);await w.close()};
 await write(root,CORE.storage.manifest,JSON.stringify({owner:"A",schema:CORE.schema}));
 const parent=await createRepository(root,"A",{name:"Parent"}),row=await createRepository(root,"A",{name:"Child"});
 const base=await root.getDirectoryHandle(CORE.repositories.directory),scope=await childRepositoryScope(root,"A",parent.id),target=await scope.getDirectoryHandle(CORE.repositories.directory,{create:true});
 const original=await base.getDirectoryHandle(row.id);
 await write(original,"payload.bin",new Blob([new Uint8Array([0,1,255])]));
 target.children.set(row.id,original);base.children.delete(row.id);
 await write(root,".cluster-note-relocation.json",JSON.stringify({schema:1,owner:"A",status:"active",path:"",parentId:parent.id,sourceOrder:[parent.id,row.id],targetOrder:[],items:[{id:row.id,phase:"moved",legacy:false}]}));
 assert.equal(await recoverRepositoryMoves(root,"A"),true);
 const restored=await base.getDirectoryHandle(row.id);
 assert.deepEqual(new Uint8Array(await (await (await restored.getFileHandle("payload.bin")).getFile()).arrayBuffer()),new Uint8Array([0,1,255]));
 assert.deepEqual((await listRepositories(root,"A")).map(x=>x.id),[parent.id,row.id]);
 assert.equal(target.children.has(row.id),false);
 assert.equal(await recoverRepositoryMoves(root,"A"),false);
});

test("recovery preserves both copies when an external edit conflicts",async()=>{
 const {recoverDirectory}=await import("../repository-relocate.js");
 const from=new Dir(),to=new Dir(),id="repo_"+crypto.randomUUID(),a=await from.getDirectoryHandle(id,{create:true}),b=await to.getDirectoryHandle(id,{create:true});
 const put=async(d,v)=>{const w=await (await d.getFileHandle("notes",{create:true})).createWritable();await w.write(v);await w.close()};
 await put(a,"new external edit");await put(b,"verified original");
 await assert.rejects(()=>recoverDirectory(from,to,id,"verified"),/moveRollbackFailed/);
 assert.equal(await (await (await a.getFileHandle("notes")).getFile()).text(),"new external edit");
 assert.equal(await (await (await b.getFileHandle("notes")).getFile()).text(),"verified original");
});

async function moveRepairFixture(phase="copying"){
 const root=new Dir(),write=async(d,n,v)=>{const w=await (await d.getFileHandle(n,{create:true})).createWritable();await w.write(v);await w.close()};
 await write(root,CORE.storage.manifest,JSON.stringify({owner:"A",schema:CORE.schema}));
 const parent=await createRepository(root,"A",{name:"Parent"}),row=await createRepository(root,"A",{name:"Source"});
 const source=await root.getDirectoryHandle(CORE.repositories.directory),scope=await childRepositoryScope(root,"A",parent.id),target=await scope.getDirectoryHandle(CORE.repositories.directory,{create:true});
 const original=await source.getDirectoryHandle(row.id),copy=await target.getDirectoryHandle(row.id,{create:true});
 await write(original,"payload.bin","original bytes");
 await copy.getDirectoryHandle(CORE.repositories.files,{create:true});
 await write(copy,CORE.repositories.manifest,await (await (await original.getFileHandle(CORE.repositories.manifest)).getFile()).text());
 await write(copy,"payload.bin","divergent bytes");
 const journal={schema:1,owner:"A",status:"active",path:"",parentId:parent.id,sourceOrder:[parent.id,row.id],targetOrder:[],items:[{id:row.id,phase,legacy:false}]};
 const putJournal=()=>write(root,".cluster-note-relocation.json",JSON.stringify(journal));
 await putJournal();
 const read=async(d,n)=>await (await (await d.getFileHandle(n)).getFile()).text();
 const recorded=async()=>JSON.parse(await read(root,".cluster-note-relocation.json"));
 return {root,source,target,original,copy,row,parent,journal,write,read,putJournal,recorded};
}
test("explicit repair preserves unverified divergent destination before removing it",async()=>{
 const {recoverRepositoryMoves,repairRepositoryMoves}=await import("../repositories.js");
 const f=await moveRepairFixture();await f.copy.removeEntry(CORE.repositories.manifest); // interrupted copy
 await assert.rejects(()=>recoverRepositoryMoves(f.root,"A"),/moveRollbackFailed/);
 assert.equal(await f.read(f.copy,"payload.bin"),"divergent bytes");
 assert.equal(await repairRepositoryMoves(f.root,"A"),true);
 assert.equal(await f.read(await f.source.getDirectoryHandle(f.row.id),"payload.bin"),"original bytes");
 assert.equal(f.target.children.has(f.row.id),false);
 const j=await f.recorded(),backup=await (await f.root.getDirectoryHandle(".cluster-note-recovery")).getDirectoryHandle(j.recoveryCopies[0].name);
 assert.equal(await f.read(backup,"payload.bin"),"divergent bytes");assert.equal(j.status,"rolledBack");
 assert.deepEqual((await listRepositories(f.root,"A")).map(x=>x.id),[f.parent.id,f.row.id]);
 assert.equal(await repairRepositoryMoves(f.root,"A"),false);
});
test("verified phase repairs divergent source while preserving it, and failure to back up leaves both",async()=>{
 const {repairRepositoryMoves}=await import("../repositories.js");const f=await moveRepairFixture("moved");
 const get=f.root.getDirectoryHandle.bind(f.root);
 f.root.getDirectoryHandle=async(n,o)=>{if(n===".cluster-note-recovery")throw Object.assign(Error("disk full"),{name:"QuotaExceededError"});return get(n,o)};
 await assert.rejects(()=>repairRepositoryMoves(f.root,"A"),{name:"QuotaExceededError"});
 assert.equal(await f.read(f.original,"payload.bin"),"original bytes");assert.equal(await f.read(f.copy,"payload.bin"),"divergent bytes");
 f.root.getDirectoryHandle=get;await repairRepositoryMoves(f.root,"A");
 const j=await f.recorded(),backup=await (await f.root.getDirectoryHandle(".cluster-note-recovery")).getDirectoryHandle(j.recoveryCopies[0].name);
 assert.equal(await f.read(backup,"payload.bin"),"original bytes");
 assert.equal(await f.read(await f.source.getDirectoryHandle(f.row.id),"payload.bin"),"divergent bytes");
});
test("rollback checkpoint survives a crash during target cleanup",async()=>{
 const {recoverRepositoryMoves,repairRepositoryMoves}=await import("../repositories.js");const f=await moveRepairFixture("verified");
 await f.write(f.original,"payload.bin","divergent bytes");
 const remove=f.target.removeEntry.bind(f.target);
 f.target.removeEntry=async(id,o)=>{if(f.copy.children.has(CORE.repositories.manifest))await f.copy.removeEntry(CORE.repositories.manifest);throw Error("interrupted cleanup")};
 await assert.rejects(()=>recoverRepositoryMoves(f.root,"A"),/interrupted cleanup/);
 assert.equal((await f.recorded()).items[0].phase,"rollbackReady");
 f.target.removeEntry=remove;assert.equal(await repairRepositoryMoves(f.root,"A"),true);
 assert.equal(await f.read(f.original,"payload.bin"),"divergent bytes");assert.equal(f.target.children.has(f.row.id),false);
});
test("invalid journal or foreign owner never permits repair writes",async()=>{
 const {repairRepositoryMoves}=await import("../repositories.js");const f=await moveRepairFixture("moved");
 const m=JSON.parse(await f.read(f.copy,CORE.repositories.manifest));await f.write(f.copy,CORE.repositories.manifest,JSON.stringify({...m,owner:"B"}));
 await assert.rejects(()=>repairRepositoryMoves(f.root,"A"),/moveRecoveryOwnership/);
 assert.equal(f.root.children.has(".cluster-note-recovery"),false);
 await f.write(f.root,".cluster-note-relocation.json","{");
 await assert.rejects(()=>repairRepositoryMoves(f.root,"A"),/moveRecoveryJournal/);
 assert.equal(f.target.children.has(f.row.id),true);assert.equal(f.source.children.has(f.row.id),true);
});
test("older interrupted cleanup with missing target manifest only repairs matching surviving bytes",async()=>{
 const {repairRepositoryMoves}=await import("../repositories.js");const f=await moveRepairFixture("moved");
 await f.copy.removeEntry(CORE.repositories.manifest);
 await assert.rejects(()=>repairRepositoryMoves(f.root,"A"),/moveRecoveryMissing/);
 assert.equal(f.target.children.has(f.row.id),true);
 await f.write(f.copy,"payload.bin","original bytes");
 assert.equal(await repairRepositoryMoves(f.root,"A"),true);
 assert.equal(await f.read(f.original,"payload.bin"),"original bytes");
});


test("mobile provider without recursive deletion repairs divergent copies and moves nested repositories",async()=>{
 const {repairRepositoryMoves,moveRepositoriesInto}=await import("../repositories.js"),f=await moveRepairFixture();
 const nested=await f.copy.getDirectoryHandle("nested",{create:true});await f.write(nested,"mobile.txt","unique nested bytes");
 const originalRemove=Dir.prototype.removeEntry;let recursiveCalls=0;
 Dir.prototype.removeEntry=async function(n,o){if(o?.recursive){recursiveCalls++;throw Object.assign(Error("recursive not supported"),{name:"InvalidModificationError"})}return originalRemove.call(this,n,o)};
 try{
  assert.equal(await repairRepositoryMoves(f.root,"A"),true);
  const j=await f.recorded(),backup=await (await f.root.getDirectoryHandle(".cluster-note-recovery")).getDirectoryHandle(j.recoveryCopies[0].name);
  assert.equal(await f.read(await backup.getDirectoryHandle("nested"),"mobile.txt"),"unique nested bytes");
  assert.equal(await f.read(f.original,"payload.bin"),"original bytes");
  await moveRepositoriesInto(f.root,"A",f.parent.id,[f.row.id]);assert.ok(f.target.children.has(f.row.id));assert.ok(!f.source.children.has(f.row.id));
  assert.equal(recursiveCalls,0);
 }finally{Dir.prototype.removeEntry=originalRemove}
});
test("cleanup denial reports exact stage and reuses verified backup on retry",async()=>{
 const {repairRepositoryMoves}=await import("../repositories.js"),f=await moveRepairFixture();
 const remove=f.copy.removeEntry.bind(f.copy);
 f.copy.removeEntry=async n=>{if(n==="payload.bin")throw Object.assign(Error("private filesystem path"),{name:"NotAllowedError"});return remove(n)};
 await assert.rejects(()=>repairRepositoryMoves(f.root,"A"),e=>e.name==="NotAllowedError"&&e.repairStage==="cleanup_target");
 const paused=await f.recorded();assert.equal(paused.items[0].phase,"rollbackReady");assert.equal(paused.recoveryCopies.length,1);
 assert.equal(await f.read(f.copy,"payload.bin"),"divergent bytes");assert.equal(await f.read(f.original,"payload.bin"),"original bytes");
 f.copy.removeEntry=remove;await repairRepositoryMoves(f.root,"A");
 const finished=await f.recorded();assert.equal(finished.recoveryCopies.length,1);assert.equal(finished.status,"rolledBack");
});
test("explicit repair preserves duplicate left by pending or restored row",async()=>{
 const {repairRepositoryMoves}=await import("../repositories.js");
 for(const phase of ["pending","restored"]){const f=await moveRepairFixture(phase);assert.equal(await repairRepositoryMoves(f.root,"A"),true);const j=await f.recorded();assert.equal(j.recoveryCopies.length,1);assert.equal(j.status,"rolledBack");assert.equal(await f.read(f.original,"payload.bin"),"original bytes")}
});


test("missing relocation destination safely closes only intact pre-deletion sources",async()=>{
 const {recoverRepositoryMoves}=await import("../repositories.js");
 const root=new Dir(),put=async(d,n,v)=>{const w=await (await d.getFileHandle(n,{create:true})).createWritable();await w.write(v);await w.close()};
 await put(root,CORE.storage.manifest,JSON.stringify({owner:"A",schema:CORE.schema}));
 const parent=await createRepository(root,"A",{name:"Destination"}),child=await createRepository(root,"A",{name:"Source"});
 const base=await root.getDirectoryHandle(CORE.repositories.directory);
 await base.removeEntry(parent.id,{recursive:true});
 await put(root,".cluster-note-relocation.json",JSON.stringify({schema:1,owner:"A",taskId:crypto.randomUUID(),status:"active",path:"",parentId:parent.id,sourceOrder:[parent.id,child.id],targetOrder:[],items:[{id:child.id,phase:"copying",legacy:false}]}));
 assert.equal(await recoverRepositoryMoves(root,"A"),true);
 assert.equal(await recoverRepositoryMoves(root,"A"),false);
 assert.ok(await base.getDirectoryHandle(child.id));
 const journal=JSON.parse(await (await (await root.getFileHandle(".cluster-note-relocation.json")).getFile()).text());
 assert.equal(journal.status,"rolledBack");
 const archive=await root.getDirectoryHandle(".cluster-note-recovery");
 assert.equal([...archive.children.keys()].filter(n=>n.startsWith("relocation-")).length,1);
 assert.equal(base.children.has(parent.id),false);
});
test("missing destination with post-deletion phase stays blocked without fabricating a folder",async()=>{
 const {recoverRepositoryMoves,repairRepositoryMoves}=await import("../repositories.js");
 const root=new Dir(),put=async(d,n,v)=>{const w=await (await d.getFileHandle(n,{create:true})).createWritable();await w.write(v);await w.close()};
 await put(root,CORE.storage.manifest,JSON.stringify({owner:"A",schema:CORE.schema}));
 const parent=await createRepository(root,"A",{name:"Destination"}),child=await createRepository(root,"A",{name:"Source"});
 const base=await root.getDirectoryHandle(CORE.repositories.directory);
 await base.removeEntry(parent.id,{recursive:true});
 await put(root,".cluster-note-relocation.json",JSON.stringify({schema:1,owner:"A",status:"active",path:"",parentId:parent.id,sourceOrder:[parent.id,child.id],targetOrder:[],items:[{id:child.id,phase:"verified",legacy:false}]}));
 await assert.rejects(()=>recoverRepositoryMoves(root,"A"),/moveRecoveryDestinationMissing/);
 await assert.rejects(()=>repairRepositoryMoves(root,"A"),/moveRecoveryDestinationMissing/);
 assert.equal(base.children.has(parent.id),false);
 const journal=JSON.parse(await (await (await root.getFileHandle(".cluster-note-relocation.json")).getFile()).text());
 assert.equal(journal.status,"active");
});


test("explicit quarantine preserves source, journal evidence and does not recreate destination",async()=>{
 const {recoverRepositoryMoves,quarantineRepositoryMove}=await import("../repositories.js");
 const root=new Dir(),put=async(d,n,v)=>{const w=await (await d.getFileHandle(n,{create:true})).createWritable();await w.write(v);await w.close()};
 await put(root,CORE.storage.manifest,JSON.stringify({owner:"A",schema:CORE.schema}));
 const parent=await createRepository(root,"A",{name:"Missing"}),child=await createRepository(root,"A",{name:"Keep"});
 const base=await root.getDirectoryHandle(CORE.repositories.directory);
 await base.removeEntry(parent.id,{recursive:true});
 const original={schema:1,owner:"A",taskId:crypto.randomUUID(),status:"active",path:"",parentId:parent.id,sourceOrder:[parent.id,child.id],targetOrder:[],items:[{id:child.id,phase:"verified",legacy:false}]};
 await put(root,".cluster-note-relocation.json",JSON.stringify(original));
 await assert.rejects(()=>quarantineRepositoryMove(root,"A"),/moveRecoveryConfirmationRequired/);
 await assert.rejects(()=>quarantineRepositoryMove(root,"B",{confirm:true}),/mismatch/);
 const result=await quarantineRepositoryMove(root,"A",{confirm:true});
 assert.equal(result.dataRestored,false);
 assert.equal(await recoverRepositoryMoves(root,"A"),false);
 assert.ok(await base.getDirectoryHandle(child.id));
 assert.equal(base.children.has(parent.id),false);
 const archive=await root.getDirectoryHandle(".cluster-note-recovery");
 assert.deepEqual(JSON.parse(await (await (await archive.getFileHandle(result.archive)).getFile()).text()),original);
 const j=JSON.parse(await (await (await root.getFileHandle(".cluster-note-relocation.json")).getFile()).text());
 assert.equal(j.status,"quarantined");assert.equal(j.quarantine.dataRestored,false);
});

test("interrupted physical deletion restores the verified repository snapshot on reload",async()=>{
 const root=new Dir(),f=await root.getFileHandle(CORE.storage.manifest,{create:true}),w=await f.createWritable();
 await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();
 const a=await createRepository(root,"A",{name:"Keep data"});
 const base=await root.getDirectoryHandle(CORE.repositories.directory);
 const dir=await base.getDirectoryHandle(a.id);
 const payload=await dir.getFileHandle("user-data.txt",{create:true});
 const out=await payload.createWritable();await out.write("important data");await out.close();
 const original=base.removeEntry.bind(base);
 base.removeEntry=async(name,options)=>{if(name===a.id)throw Object.assign(Error("interrupted"),{name:"AbortError"});return original(name,options)};
 const result=await deleteRepositories(root,"A",[a.id]);
 assert.deepEqual(result.deleted,[]);assert.deepEqual(result.failed,[a.id]);
 base.removeEntry=original;
 const rows=await listRepositories(root,"A");
 assert.ok(rows.some(r=>r.id===a.id));
 const restored=await base.getDirectoryHandle(a.id);
 assert.equal(await (await (await restored.getFileHandle("user-data.txt")).getFile()).text(),"important data");
 assert.equal([...base.children.keys()].some(name=>name.startsWith(".cluster-note-delete-")),false);
});

test("stale deletion is idempotent only when the repository directory is physically absent",async()=>{const root=new Dir(),f=await root.getFileHandle(CORE.storage.manifest,{create:true}),w=await f.createWritable();await w.write(JSON.stringify({owner:"A",schema:CORE.schema}));await w.close();const a=await createRepository(root,"A",{name:"Missing"}),b=await createRepository(root,"A",{name:"Damaged"}),base=await root.getDirectoryHandle(CORE.repositories.directory);await base.removeEntry(a.id,{recursive:true});const missingResult=await deleteRepositories(root,"A",[a.id]);assert.deepEqual(missingResult.deleted,[a.id]);assert.deepEqual(missingResult.methods,["already_missing"]);const dir=await base.getDirectoryHandle(b.id);await dir.removeEntry(CORE.repositories.manifest);const damaged=await deleteRepositories(root,"A",[b.id]);assert.deepEqual(damaged.deleted,[]);assert.deepEqual(damaged.failed,[b.id]);assert.equal(await base.getDirectoryHandle(b.id),dir)})

test("legacy repair retains an exact published index and does not scan unrelated repositories on reopen",async()=>{
 await import("fake-indexeddb/auto");
 const {ensureTableDirectory,repairRepositoryMoves}=await import("../repositories.js");
 const {registerStorageRoot,storageDescriptor}=await import("../storage-provider.js?v="+CORE.version.replaceAll(".",""));
 const cache=await import("../table-directory-index.js?v="+CORE.version.replaceAll(".",""));
 const f=await moveRepairFixture("copying");
 const identity=registerStorageRoot(f.root,storageDescriptor({owner:"A",provider:CORE.storageProvider.providers.local,rootId:"repair-cache-"+crypto.randomUUID()}));
 // Simulate a ready index published before the interrupted copy began.
 await f.target.removeEntry(f.row.id,{recursive:true});
 await ensureTableDirectory(f.root,"A",{force:true});
 f.target.children.set(f.row.id,f.copy);
 const phases=[];assert.equal(await repairRepositoryMoves(f.root,"A",p=>phases.push(p)),true);
 assert.equal(await cache.directoryReady(identity,null),true);
 assert.equal(await ensureTableDirectory(f.root,"A"),false);
 assert.equal((await cache.directoryPage(identity,"",0,10)).total,2);
 assert.equal((await cache.directoryPage(identity,f.parent.id,0,10)).total,0);
 assert.ok(phases.some(p=>p.phase==="index"&&p.done===p.total));
});
