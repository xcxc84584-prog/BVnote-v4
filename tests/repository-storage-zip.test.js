import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {webcrypto} from "node:crypto";
import {CORE} from "../linkcore.js?v=0120";
import {makeZip,classicZipLimits,zipBlobEntry} from "../agent-artifacts.js?v=0120";
import {exportStorageZip,validateStorageZip,importStorageZip,storageZipDiagnostic,storageZipStep} from "../repository-storage-zip.js?v=0120";
if(!globalThis.crypto)Object.defineProperty(globalThis,"crypto",{value:webcrypto});
const missing=()=>new DOMException("Not found","NotFoundError");
class File {
 kind="file";data=new Blob([]);
 constructor(name){this.name=name}
 async getFile(){return this.data}
 async createWritable(){const chunks=[];return new WritableStream({write:x=>chunks.push(x),close:()=>{this.data=new Blob(chunks)}})}
}
class Directory {
 kind="directory";children=new Map();
 constructor(name){this.name=name}
 async *entries(){yield* this.children.entries()}
 async getDirectoryHandle(name,{create=false}={}){return this.get(name,create,Directory)}
 async getFileHandle(name,{create=false}={}){return this.get(name,create,File)}
 get(name,create,Type){if(!this.children.has(name)&&create)this.children.set(name,new Type(name));const e=this.children.get(name);if(!e)throw missing();if(!(e instanceof Type))throw Error("type");return e}
 async removeEntry(name){if(!this.children.delete(name))throw missing()}
}
const owner="test-owner";
async function write(dir,name,body){const f=await dir.getFileHandle(name,{create:true});f.data=new Blob([body]);return f}
async function makeRoot(name){const root=new Directory(name);await write(root,CORE.storage.manifest,JSON.stringify({owner,schema:CORE.schema}));await write(root,"outside.txt","keep");return root}
test("storage ZIP round trip preserves root path, root owner and unrelated files",async()=>{
 const source=await makeRoot("C3"),target=await makeRoot("C5"),base=await source.getDirectoryHandle(CORE.repositories.directory,{create:true});
 const id="repo_12345678-1234-1234-1234-123456789abc",repo=await base.getDirectoryHandle(id,{create:true});
 await write(repo,CORE.repositories.manifest,JSON.stringify({owner,id,schema:CORE.repositories.schema}));
 const files=await repo.getDirectoryHandle("files",{create:true});await write(files,"中文.txt","hello");await files.getDirectoryHandle("empty",{create:true});
 const old=await target.getDirectoryHandle(CORE.repositories.directory,{create:true});await write(old,"old.txt","old");
 const zip=await exportStorageZip(source,owner),rows=await validateStorageZip(zip,owner);await importStorageZip(target,owner,rows);
 assert.equal(target.name,"C5");assert.equal(await (await (await target.getFileHandle("outside.txt")).getFile()).text(),"keep");
 assert.deepEqual(JSON.parse(await (await (await target.getFileHandle(CORE.storage.manifest)).getFile()).text()),{owner,schema:CORE.schema});
 const restored=await (await (await target.getDirectoryHandle(CORE.repositories.directory)).getDirectoryHandle(id)).getDirectoryHandle("files");assert.equal(await (await (await restored.getFileHandle("中文.txt")).getFile()).text(),"hello");assert.equal((await restored.getDirectoryHandle("empty")).kind,"directory");
 await assert.rejects(()=>target.getDirectoryHandle(CORE.repositories.directory).then(d=>d.getFileHandle("old.txt")));assert.equal([...target.children].some(([k])=>k.startsWith(CORE.storage.archive.backupPrefix)),false);
 await assert.rejects(()=>validateStorageZip(zip,"other-owner"));
});
test("reject malformed ZIP and manifest traversal before disk mutation",async()=>{
 await assert.rejects(()=>validateStorageZip(new Blob(["not zip"]),owner));
 const data=new Blob([JSON.stringify({schema:CORE.storage.archive.schema,owner,rows:[{path:[".."],kind:"directory"}]})]);
 const zip=makeZip([await zipBlobEntry(CORE.storage.archive.manifest,data,()=>true)],classicZipLimits);
 await assert.rejects(()=>validateStorageZip(zip,owner));
});
test("rollback keeps original tree when publishing incoming files fails",async()=>{
 const source=await makeRoot("source"),dest=await makeRoot("target");
 await write(await source.getDirectoryHandle(CORE.repositories.directory,{create:true}),"new.txt","new");
 await write(await dest.getDirectoryHandle(CORE.repositories.directory,{create:true}),"old.txt","old");
 const rows=await validateStorageZip(await exportStorageZip(source,owner),owner);
 const original=dest.getDirectoryHandle.bind(dest);let inject=true;
 dest.getDirectoryHandle=async(name,options)=>{const d=await original(name,options);if(name===CORE.repositories.directory&&options?.create&&inject){inject=false;d.getFileHandle=async()=>{throw Error("injected write failure")}}return d};
 await assert.rejects(()=>importStorageZip(dest,owner,rows));const base=await original(CORE.repositories.directory);assert.equal(await (await (await base.getFileHandle("old.txt")).getFile()).text(),"old");
});
test("archive actions remain outside initialization layout",()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8"),setup=html.match(/<section id="setup"[\s\S]*?<\/section>/)?.[0],dialog=html.match(/<dialog id="repositoryDialog"[\s\S]*?<\/dialog>/)?.[0];
 assert.ok(setup?.includes('class="setupActions storageChoices"'));assert.ok(!setup.includes("repositoryZipPicker"));assert.ok(dialog?.includes('class="repositoryPathActions"'));assert.ok(!dialog.includes("repositoryZipPicker"));assert.ok(dialog.includes("repositoryExport"));
 const css=readFileSync(new URL("../style.css",import.meta.url),"utf8").split("/* Storage settings dialog only:").at(-1);assert.ok(css.includes("#repositoryDialog .repositoryPathActions"));assert.ok(!css.includes("#setup{"));
});

test("archive progress reports real known file totals and bytes",async()=>{
 const root=await makeRoot("source"),base=await root.getDirectoryHandle(CORE.repositories.directory,{create:true});
 await write(base,"a.txt","hello");await write(base,"b.txt","world!");
 const stages=[];const zip=await exportStorageZip(root,owner,{progress:(done,total,detail)=>stages.push({done,total,...detail})});
 const packing=stages.filter(x=>x.phase==="pack").at(-1);
 assert.deepEqual(packing,{done:2,total:2,phase:"pack",bytes:11,totalBytes:11});
 const importing=[];const rows=await validateStorageZip(zip,owner,{progress:(done,total,detail)=>importing.push({done,total,...detail})});
 assert.equal(importing.filter(x=>x.phase==="manifest").at(-1).done,rows.length);
 const target=await makeRoot("target"),writing=[];
 await importStorageZip(target,owner,rows,{progress:(done,total,detail)=>writing.push({done,total,...detail})});
 assert.deepEqual(writing.filter(x=>x.phase==="publish").at(-1),{done:2,total:2,phase:"publish",bytes:11,totalBytes:11});
});
test("export aborts during chunk progress and never returns a ZIP",async()=>{
 const root=await makeRoot("source"),base=await root.getDirectoryHandle(CORE.repositories.directory,{create:true});await write(base,"a.txt","hello");
 const controller=new AbortController();
 await assert.rejects(()=>exportStorageZip(root,owner,{signal:controller.signal,progress:(_done,_total,p)=>{if(p.phase==="pack"&&p.bytes>0)controller.abort()}}));
 assert.equal(await (await (await base.getFileHandle("a.txt")).getFile()).text(),"hello");
});
test("cancel during restore rolls back prior repositories and removes temporary tree",async()=>{
 const root=await makeRoot("source"),target=await makeRoot("target");
 await write(await root.getDirectoryHandle(CORE.repositories.directory,{create:true}),"new.txt","new data");
 await write(await target.getDirectoryHandle(CORE.repositories.directory,{create:true}),"old.txt","original data");
 const rows=await validateStorageZip(await exportStorageZip(root,owner),owner);
 const controller=new AbortController(),phases=[];
 await assert.rejects(()=>importStorageZip(target,owner,rows,{signal:controller.signal,progress:(_done,_total,p)=>{phases.push(p.phase);if(p.phase==="publish"&&p.bytes>0)controller.abort()}}));
 assert.ok(phases.includes("rollback"));assert.equal(await (await (await (await target.getDirectoryHandle(CORE.repositories.directory)).getFileHandle("old.txt")).getFile()).text(),"original data");
 await assert.rejects(()=>target.getDirectoryHandle(CORE.repositories.directory).then(d=>d.getFileHandle("new.txt")));
 assert.equal([...target.children].some(([k])=>k.startsWith(CORE.storage.archive.backupPrefix)),false);
 assert.equal(target.name,"target");
});
test("cancel while validating a ZIP rejects before repository mutation",async()=>{
 const root=await makeRoot("source");await write(await root.getDirectoryHandle(CORE.repositories.directory,{create:true}),"a.txt","hello");
 const zip=await exportStorageZip(root,owner),controller=new AbortController();
 await assert.rejects(()=>validateStorageZip(zip,owner,{signal:controller.signal,progress:(_done,_total,p)=>{if(p.phase==="verify"&&p.bytes>0)controller.abort()}}));
});

test("ZIP diagnostics distinguish account, schema, checksum, and permission errors",async()=>{const root=await makeRoot("source");const zip=await exportStorageZip(root,owner);await assert.rejects(()=>validateStorageZip(zip,"other"),e=>storageZipDiagnostic(e)==="owner");const data=new Blob([JSON.stringify({schema:99,owner,rows:[]})]);const other=makeZip([await zipBlobEntry(CORE.storage.archive.manifest,data,()=>true)],classicZipLimits);await assert.rejects(()=>validateStorageZip(other,owner),e=>storageZipDiagnostic(e)==="schema");root.queryPermission=async()=>"prompt";await assert.rejects(()=>exportStorageZip(root,owner),e=>storageZipDiagnostic(e)==="permission");assert.equal(storageZipDiagnostic(new DOMException("private data","QuotaExceededError")),"quota");assert.equal(storageZipDiagnostic(Error("private path")),"operation")});
test("export rejects ambiguous paths rather than creating an unrestorable backup",async()=>{const root=await makeRoot("source"),base=await root.getDirectoryHandle(CORE.repositories.directory,{create:true});await write(base,"A.txt","one");await write(base,"a.txt","two");await assert.rejects(()=>exportStorageZip(root,owner),e=>storageZipDiagnostic(e)==="path")});

test("native writable API stages chunks and empty files without stream adapters",async()=>{
 const source=await makeRoot("source"),target=await makeRoot("target"),base=await source.getDirectoryHandle(CORE.repositories.directory,{create:true});
 const size=CORE.storage.archive.writeChunkBytes*2+17;await write(base,"binary.dat",new Uint8Array(size).fill(91));await write(base,"empty.txt","");
 const original=File.prototype.createWritable,counts=[];File.prototype.createWritable=async function(){const file=this,chunks=[];let closed=false;return {async write(chunk){assert.ok(!closed);counts.push(chunk.byteLength);chunks.push(chunk)},async close(){closed=true;file.data=new Blob(chunks)},async abort(){closed=true},getWriter(){throw Error("native API must not getWriter")}}};
 try{const rows=await validateStorageZip(await exportStorageZip(source,owner),owner);await importStorageZip(target,owner,rows);const result=await target.getDirectoryHandle(CORE.repositories.directory),file=await (await result.getFileHandle("binary.dat")).getFile();assert.equal(file.size,size);assert.equal((await new Uint8Array(await file.arrayBuffer())).every(x=>x===91),true);assert.equal((await (await result.getFileHandle("empty.txt")).getFile()).size,0);assert.ok(counts.length>=6);assert.ok(counts.every(x=>x<=CORE.storage.archive.writeChunkBytes))}finally{File.prototype.createWritable=original}
});
test("stage write failure identifies exact step and preserves original tree",async()=>{
 const source=await makeRoot("source"),target=await makeRoot("target");await write(await source.getDirectoryHandle(CORE.repositories.directory,{create:true}),"new.txt","new");await write(await target.getDirectoryHandle(CORE.repositories.directory,{create:true}),"old.txt","old");
 const rows=await validateStorageZip(await exportStorageZip(source,owner),owner),original=File.prototype.createWritable;
 File.prototype.createWritable=async function(){return {async write(){throw new DOMException("private filename","NotAllowedError")},async close(){},async abort(){}}};
 try{await assert.rejects(()=>importStorageZip(target,owner,rows),e=>storageZipStep(e)==="file_write"&&storageZipDiagnostic(e)==="permission")}finally{File.prototype.createWritable=original}
 assert.equal(await (await (await (await target.getDirectoryHandle(CORE.repositories.directory)).getFileHandle("old.txt")).getFile()).text(),"old");assert.equal([...target.children].some(([k])=>k.startsWith(CORE.storage.archive.backupPrefix)),false);
});
test("staging rejects a silent short write before replacing repositories",async()=>{
 const source=await makeRoot("source"),target=await makeRoot("target");await write(await source.getDirectoryHandle(CORE.repositories.directory,{create:true}),"new.txt","new");await write(await target.getDirectoryHandle(CORE.repositories.directory,{create:true}),"old.txt","old");
 const rows=await validateStorageZip(await exportStorageZip(source,owner),owner),original=File.prototype.createWritable;
 File.prototype.createWritable=async function(){return {async write(){},async close(){},async abort(){}}};
 try{await assert.rejects(()=>importStorageZip(target,owner,rows),e=>storageZipStep(e)==="file_verify"&&storageZipDiagnostic(e)==="write")}finally{File.prototype.createWritable=original}
 assert.equal(await (await (await (await target.getDirectoryHandle(CORE.repositories.directory)).getFileHandle("old.txt")).getFile()).text(),"old");
});
