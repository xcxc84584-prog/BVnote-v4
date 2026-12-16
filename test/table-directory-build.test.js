import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import {CORE} from "../linkcore.js";
import {ensureTableDirectory} from "../repositories.js";
import {directoryPage,directoryReady,directoryNode} from "../table-directory-index.js";
const C=CORE.repositories;
const missing=()=>Object.assign(Error("missing"),{name:"NotFoundError"});
class Dir{
 kind="directory";children=new Map();reads=new Map();onEntries=null;
 async getDirectoryHandle(n){const h=this.children.get(n);if(!h||h.kind!=="directory")throw missing();return h}
 async getFileHandle(n){this.reads.set(n,(this.reads.get(n)||0)+1);const h=this.children.get(n);if(!h||h.kind!=="file")throw missing();return h}
 async *entries(){await this.onEntries?.();yield* this.children.entries()}
 json(n,data){this.children.set(n,{kind:"file",getFile:async()=>new Blob([JSON.stringify(data)])})}
 folder(n){const d=new Dir();this.children.set(n,d);return d}
}
const id=n=>"repo_00000000-0000-4000-8000-"+String(n).padStart(12,"0");
function fixture(owner){const root=new Dir();root.json(CORE.storage.manifest,{owner,schema:CORE.schema});const base=root.folder(C.directory);let entries=0,active=0,peak=0;const all=[];
 function add(base,n,ownerId=owner){const d=base.folder(id(n));d.json(C.manifest,{id:id(n),owner:ownerId,schema:C.schema,name:"Node "+n,description:"",icon:"folder",updatedAt:"2026-12-01"});all.push(d);return d}
 function branch(d){const b=d.folder(C.directory);b.onEntries=async()=>{entries++;active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,5));active--};return b}
 const a=add(base,1),b=add(base,2),c=add(base,3);add(base,99,"other-owner");add(branch(a),4);const e=add(branch(b),5);add(branch(c),6);add(branch(e),7);
 return {root,all,stats:()=>({entries,peak})}
}
test("initial index build reports real discovery, validates each manifest once, batches traversal and reuses ready index",async()=>{
 const owner="progress-owner",{root,all,stats}=fixture(owner),events=[];
 assert.equal(await ensureTableDirectory(root,owner,{onProgress:p=>events.push(p)}),true);
 const last=events.at(-1);assert.equal(last.stage,"done");assert.equal(last.done,8);assert.equal(last.discovered,8);assert.equal(last.nodes,7);assert.equal(last.manifests,8);
 assert.ok(events.some(x=>x.stage==="scan"&&x.done>0&&x.done<x.discovered));
 assert.equal(root.reads.get(CORE.storage.manifest),1);
 for(const d of all)assert.equal(d.reads.get(C.manifest),1);
 assert.ok(stats().peak>1);assert.ok(stats().peak<=C.tableDirectory.buildParallel);
 assert.equal((await directoryPage(owner,"",0,10)).total,3);
 assert.equal((await directoryNode(owner,id(1))).childCount,1);
 assert.equal(await directoryNode(owner,id(99)),null);
 assert.equal((await directoryPage(owner,id(1)+"/"+id(4),0,10)).total,0);
 const before=stats().entries;assert.equal(await ensureTableDirectory(root,owner),false);assert.equal(stats().entries,before);
});
test("cancelled index build never publishes a ready partial index",async()=>{
 const owner="cancel-build-owner",{root}=fixture(owner),controller=new AbortController();
 await assert.rejects(ensureTableDirectory(root,owner,{signal:controller.signal,onProgress:p=>{if(p.stage==="scan"&&p.done>0)controller.abort()}}),e=>e.name==="AbortError");
 assert.equal(await directoryReady(owner),false);
 assert.equal(await ensureTableDirectory(root,owner),true);
});

test("cancelled warm rebuild leaves published generation available",async()=>{
 const owner="warm-cancel", {root}=fixture(owner);await ensureTableDirectory(root,owner);const before=await directoryPage(owner,"",0,10),controller=new AbortController();await assert.rejects(ensureTableDirectory(root,owner,{force:true,signal:controller.signal,onProgress:p=>{if(p.stage==="scan"&&p.done>0)controller.abort()}}),e=>e.name==="AbortError");assert.deepEqual(await directoryPage(owner,"",0,10),before);assert.equal(await directoryReady(owner),true);
});

test("denied IndexedDB still yields a navigable list from verified manifests",async()=>{
 const owner="blocked-index-owner",{root}=fixture(owner);
 const cache=await import("../table-directory-index.js?v="+CORE.version.replaceAll(".",""));
 const old=globalThis.indexedDB;
 // Browser storage permission failures can make open throw synchronously.
 Object.defineProperty(globalThis,"indexedDB",{configurable:true,writable:true,value:{open(){throw new DOMException("Denied","SecurityError")}}});
 try{
  assert.equal(await ensureTableDirectory(root,owner),true);
  assert.equal(cache.isVolatileDirectory(owner),true);
  const page=await cache.directoryPage(owner,"",0,2);
  assert.equal(page.total,3);assert.equal(page.rows.length,2);
  assert.equal((await cache.directoryPage(owner,id(1),0,10)).rows[0].id,id(4));
  assert.equal(await cache.directoryNode(owner,id(99)),null);
  assert.deepEqual(await cache.directorySelectionIds(owner,id(1),{all:true,ids:[]},page.revision),[id(4)]);
  await cache.invalidateDirectory(owner);
  await assert.rejects(cache.directoryIds(owner,"",page.revision),/manageOrderChanged/);
  assert.equal(await ensureTableDirectory(root,owner),true);
 }finally{Object.defineProperty(globalThis,"indexedDB",{configurable:true,writable:true,value:old})}
});

test("published corrupt cache is detected and rebuilt without modifying manifests",async()=>{
 const owner="corrupt-ready-owner",{root,all}=fixture(owner);
 await ensureTableDirectory(root,owner);
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(C.tableDirectory.db,C.tableDirectory.schema);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 await new Promise((resolve,reject)=>{const tx=db.transaction(["state","rows"],"readwrite"),req=tx.objectStore("state").get(owner);req.onsuccess=()=>{const key=[ [owner,req.result.active],"",0],rows=tx.objectStore("rows"),r=rows.get(key);r.onsuccess=()=>rows.put({...r.result,json:"{"})};tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)});
 db.close();
 assert.equal(await directoryReady(owner),false);
 const before=await Promise.all(all.map(d=>d.children.get(C.manifest).getFile().then(f=>f.text())));
 assert.equal(await ensureTableDirectory(root,owner),true);
 assert.equal((await directoryPage(owner,"",0,10)).total,3);
 assert.deepEqual(await Promise.all(all.map(d=>d.children.get(C.manifest).getFile().then(f=>f.text()))),before);
});
