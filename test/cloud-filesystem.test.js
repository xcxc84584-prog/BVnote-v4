import test from "node:test";
import assert from "node:assert/strict";
import {CORE} from "../linkcore.js";
import {openCloudFilesystem,cloudError,createCloudRequest} from "../cloud-filesystem.js";
const A=CORE.agentAPI,D=CORE.agentStorage;
function mock(){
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
 if(op==="trash"){rows.delete(b.id);return {trashed:true}}throw Error(op)};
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
