import test from "node:test";
import assert from "node:assert/strict";
import {CORE} from "../linkcore.js";
import {bindRoot} from "../storage.js";
import {createRepository,listRepositories,updateRepository,deleteRepositories,childRepositoryScope,workspaceDirectory,saveRepositoryOrder} from "../repositories.js";
import {readIndex,markDirty,commitDelta} from "../workspace-index.js";
import {transferEntries} from "../workspace-transfer.js";
import {openCloudFilesystem,cloudError,createCloudRequest} from "../cloud-filesystem.js";
const A=CORE.agentAPI,D=CORE.agentStorage;
export function mock(){
 let seq=0;const rows=new Map([["root",{id:"root",name:"root",mimeType:D.folderMime}]]),calls=[],tickets=new Map();
 const meta=f=>({id:f.id,name:f.name,mimeType:f.mimeType,size:String(f.data?.length||0),version:String(f.version||1)});
 const request=async(op,b={})=>{calls.push(op);const f=rows.get(b.id);if(op==="status")return {folder:{id:"root"}};
 if(op==="metadata")return {file:meta(f)};
 if(op==="list"){const all=[...rows.values()].filter(x=>x.parent===b.parentId),offset=Number(b.pageToken||0);return {files:all.slice(offset,offset+1).map(meta),nextPageToken:offset+1<all.length?String(offset+1):null}}
 if(op==="mkdir"||op==="create"){const id="f"+(++seq),row={id,name:b.name,parent:b.parentId,mimeType:op==="mkdir"?D.folderMime:"application/octet-stream",data:new Uint8Array(),version:1};rows.set(id,row);return {file:meta(row)}}
 if(op==="read")return {file:meta(f),content:btoa(Array.from(f.data,x=>String.fromCharCode(x)).join(""))};
 if(op==="write"){assert.equal(b.version,String(f.version));f.data=Uint8Array.from(atob(b.content),x=>x.charCodeAt(0));f.version++;return {file:meta(f)}}
 if(op==="upload_start"){assert.equal(b.version,String(f.version));tickets.set("ticket",{f,total:b.total,data:new Uint8Array(b.total)});return {session:"ticket",nextOffset:0,total:b.total,chunkBytes:A.chunkBytes}}
 if(op==="upload_chunk"){const t=tickets.get(b.session),bytes=Uint8Array.from(atob(b.content),x=>x.charCodeAt(0));t.data.set(bytes,b.offset);const nextOffset=b.offset+bytes.length,done=nextOffset===t.total;if(done){t.f.data=t.data;t.f.version++}return {total:t.total,nextOffset,done,...(done?{file:{id:t.f.id}}:{})}}
 if(op==="download_chunk"){const bytes=f.data.slice(b.offset,b.offset+b.length),nextOffset=b.offset+bytes.length;return {id:f.id,version:String(f.version),total:f.data.length,offset:b.offset,nextOffset,done:nextOffset===f.data.length,content:btoa(Array.from(bytes,x=>String.fromCharCode(x)).join(""))}}
 if(op==="trash"){const children=id=>[...rows.values()].filter(x=>x.parent===id);const remove=id=>{for(const child of children(id))remove(child.id);rows.delete(id)};if(children(b.id).length&&!b.recursive)throw cloudError("directory_not_empty",409);remove(b.id);return {trashed:true}}throw Error(op)};
 return {request,rows,calls};
}
test("native-shaped handles, pagination, sequential writes, abort and identity",async()=>{
 const m=mock(),v=await openCloudFilesystem({owner:"u",request:m.request}),r=v.root;
 const d=await r.getDirectoryHandle("notes",{create:true}),f=await d.getFileHandle("a",{create:true}),w=await f.createWritable();await w.write("hello");await w.write(" world");await w.close();assert.equal(await (await f.getFile()).text(),"hello world");
 const edit=await f.createWritable({keepExistingData:true});await edit.seek(6);await edit.write("there");await edit.close();assert.equal(await (await f.getFile()).text(),"hello there");
 const abandoned=await f.createWritable();await abandoned.write("bad");await abandoned.abort();assert.equal(await (await f.getFile()).text(),"hello there");
 await d.getFileHandle("b",{create:true});const names=[];for await(const [name] of d.entries())names.push(name);assert.deepEqual(names,["a","b"]);
 assert.ok(await f.isSameEntry(await d.getFileHandle("a")));assert.equal(await f.isSameEntry(d),false);
 await assert.rejects(d.getDirectoryHandle("a"),{name:"TypeMismatchError"});await d.removeEntry("a");await assert.rejects(d.getFileHandle("a"),{name:"NotFoundError"});v.dispose();await assert.rejects(d.getFileHandle("b"),{name:"InvalidStateError"});
});
test("large file uses resumable replacement and versioned chunks",async()=>{const m=mock(),{root}=await openCloudFilesystem({owner:"u",request:m.request}),f=await root.getFileHandle("large",{create:true}),w=await f.createWritable();const data=new Uint8Array(A.chunkBytes+3).fill(42);await w.write(data);await w.close();assert.deepEqual(new Uint8Array(await (await f.getFile()).arrayBuffer()),data);assert.equal(m.calls.filter(x=>x==="upload_chunk").length,2);assert.equal(m.calls.filter(x=>x==="download_chunk").length,2)});
test("binding mismatch and API errors fail closed",async()=>{const m=mock();await assert.rejects(openCloudFilesystem({owner:"u",rootId:"other",request:m.request}),{name:"InvalidStateError"});assert.equal(cloudError("not_found",404).name,"NotFoundError");assert.equal(cloudError("version_conflict",409).name,"InvalidModificationError")});
test("HTTP telemetry excludes token and payload",async()=>{const logs=[],request=createCloudRequest({getToken:async()=>"SECRET",record:(...args)=>logs.push(args),fetcher:async()=>Response.json({ok:true,trace:crypto.randomUUID()})});await request("read",{id:"PRIVATE"});const s=JSON.stringify(logs);assert.ok(!s.includes("SECRET")&&!s.includes("PRIVATE"));assert.equal(logs[0][2].status,200);assert.ok(logs[0][2].bytesIn>0)});

async function put(dir,name,data){const h=await dir.getFileHandle(name,{create:true}),w=await h.createWritable();await w.write(data);await w.close()}
test("real repository and workspace modules operate through cloud handles",async()=>{
 const m=mock(),owner="u",{root}=await openCloudFilesystem({owner,request:m.request});await bindRoot(root,owner,true,{persist:false});
 const input={name:"Parent",description:"",icon:"folder"},parent=await createRepository(root,owner,input),other=await createRepository(root,owner,{...input,name:"Other"});
 await updateRepository(root,owner,parent.id,{...input,name:"Updated"});assert.equal((await listRepositories(root,owner,false)).find(r=>r.id===parent.id).name,"Updated");
 const ids=(await listRepositories(root,owner,false)).map(r=>r.id);await saveRepositoryOrder(root,owner,[...ids].reverse(),ids);assert.deepEqual((await listRepositories(root,owner,false)).map(r=>r.id),[...ids].reverse());
 const scope=await childRepositoryScope(root,owner,parent.id),child=await createRepository(scope,owner,{...input,name:"Child"});const deeper=await childRepositoryScope(scope,owner,child.id);const grand=await createRepository(deeper,owner,{...input,name:"Grandchild"});assert.equal((await listRepositories(deeper,owner,false))[0].id,grand.id);
 const source=await workspaceDirectory(root,owner,parent.id),destination=await workspaceDirectory(scope,owner,child.id),C=CORE.workspace,entries=await source.getDirectoryHandle(C.entries,{create:true}),files=await source.getDirectoryHandle(CORE.repositories.files,{create:true});
 const msg={id:crypto.randomUUID(),schema:C.schema,kind:C.kinds.text,text:"hello",createdAt:new Date().toISOString(),pinned:true},bytes=new Uint8Array(A.maxFileBytes+1).fill(7),attachment={id:crypto.randomUUID(),schema:C.schema,kind:C.kinds.file,name:"test.pdf",mime:"application/pdf",size:bytes.length,createdAt:new Date().toISOString()};
 await put(entries,msg.id+".json",JSON.stringify(msg));await put(files,attachment.id,bytes);await put(entries,attachment.id+".json",JSON.stringify(attachment));const index=await readIndex(source,entries);assert.equal(index.rows.length,2);assert.equal(index.failed,0);
 const moved=await transferEntries({source,sourceEntries:entries,sourceFiles:files,destination,rows:index.rows});assert.equal(moved.failed.length,0);assert.equal(moved.moved.length,2);assert.ok(moved.indexUpdated);const dstEntries=await destination.getDirectoryHandle(C.entries),dstFiles=await destination.getDirectoryHandle(CORE.repositories.files);assert.equal((await readIndex(destination,dstEntries)).rows.length,2);assert.deepEqual(new Uint8Array(await (await (await dstFiles.getFileHandle(attachment.id)).getFile()).arrayBuffer()),bytes);await assert.rejects(entries.getFileHandle(msg.id+".json"),{name:"NotFoundError"});
 const removed=await deleteRepositories(root,owner,[parent.id]);assert.deepEqual(removed.deleted,[parent.id]);assert.deepEqual((await listRepositories(root,owner,false)).map(r=>r.id),[other.id]);
});

test("parallel directory reads share only an in-flight listing, not stale snapshots",async()=>{const m=mock(),{root}=await openCloudFilesystem({owner:"u",request:m.request});const a=await root.getFileHandle("a",{create:true});const before=m.calls.filter(x=>x==="list").length;const [x,y]=await Promise.all([root.getFileHandle("a"),root.getFileHandle("missing").catch(e=>e)]);assert.ok(await x.isSameEntry(a));assert.equal(y.name,"NotFoundError");assert.equal(m.calls.filter(x=>x==="list").length-before,1);await root.getFileHandle("b",{create:true});const names=[];for await(const [name] of root.entries())names.push(name);assert.deepEqual(names,["a","b"])});

test("newly created handles remain usable before Drive list indexing catches up",async()=>{const m=mock();let hide=false;const request=async(op,b)=>{const r=await m.request(op,b);if(op==="list"&&hide)return {...r,files:[]};return r};const {root}=await openCloudFilesystem({owner:"u",request});const file=await root.getFileHandle("fresh",{create:true});hide=true;assert.ok(await file.isSameEntry(await root.getFileHandle("fresh")));await root.removeEntry("fresh");await assert.rejects(root.getFileHandle("fresh"),{name:"NotFoundError"})});

test("first write retries once when a new empty file version advances",async()=>{const m=mock();let writes=0;const request=async(op,b)=>{if(op==="write"&&++writes===1){m.rows.get(b.id).version++;throw cloudError("version_conflict",409)}return m.request(op,b)};const {root}=await openCloudFilesystem({owner:"u",request});const file=await root.getFileHandle("fresh",{create:true}),w=await file.createWritable();await w.write("hello");await w.close();assert.equal(writes,2);assert.equal(await (await file.getFile()).text(),"hello")});
test("first write never retries after another writer adds content",async()=>{const m=mock();let writes=0;const request=async(op,b)=>{if(op==="write"){writes++;const row=m.rows.get(b.id);row.data=new TextEncoder().encode("external");row.version++;throw cloudError("version_conflict",409)}return m.request(op,b)};const {root}=await openCloudFilesystem({owner:"u",request});const file=await root.getFileHandle("fresh",{create:true}),w=await file.createWritable();await w.write("hello");await assert.rejects(w.close(),{message:"version_conflict"});assert.equal(writes,1);assert.equal(await (await file.getFile()).text(),"external")});

test("small read accepts a newer coherent server snapshot after stale preliminary metadata",async()=>{const m=mock();let changed=false;const request=async(op,b)=>{if(op==="read"&&!changed){changed=true;const row=m.rows.get(b.id);row.version++;row.data=new TextEncoder().encode("new snapshot")}return m.request(op,b)};const {root}=await openCloudFilesystem({owner:"u",request});const f=await root.getFileHandle("a",{create:true});assert.equal(await (await f.getFile()).text(),"new snapshot")});
test("read retries a transient version conflict but does not retry writes",async()=>{const m=mock();let reads=0;const request=async(op,b)=>{if(op==="read"&&++reads===1)throw cloudError("version_conflict",409);return m.request(op,b)};const {root}=await openCloudFilesystem({owner:"u",request});const f=await root.getFileHandle("a",{create:true});assert.equal(await (await f.getFile()).text(),"");assert.equal(reads,2)});
