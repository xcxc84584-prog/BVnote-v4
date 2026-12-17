import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import {directoryReady,startDirectoryBuild,finishDirectoryBuild,writeDirectoryBranch,directoryPage,directoryNode,applyDirectoryChange,invalidateDirectory,directoryIds,directorySelectionIds,discardDirectoryBuild,reclaimDirectoryGeneration} from "../table-directory-index.js";
const row=(id,name=id)=>({id,name,description:"",icon:"folder",createdAt:"",updatedAt:"",hasAvatar:true,avatar:new Uint8Array([1]),messages:[1]});
test("incompatible legacy index remains intact while isolated cache rebuilds",async()=>{
 const legacy=await new Promise((resolve,reject)=>{const r=indexedDB.open("cluster-note-table-directory",1);r.onupgradeneeded=()=>{r.result.createObjectStore("state",{keyPath:"owner"}).put({owner:"legacy",ready:false,mutation:"keep"})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 legacy.close();
 assert.equal(await directoryReady("legacy"),false);
 const generation=await startDirectoryBuild("repair");
 await writeDirectoryBranch("repair","",[row("r1","Recovered")]);
 await finishDirectoryBuild("repair",generation);
 assert.equal((await directoryPage("repair","",0,1)).rows[0].name,"Recovered");
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("cluster-note-table-directory",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 const state=await new Promise((resolve,reject)=>{const r=db.transaction("state").objectStore("state").get("legacy");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 db.close();assert.equal(state.mutation,"keep");
});
test("independent persistent index supports bounded ranges, prefix search, mutation and subtree removal",async()=>{
 const owner="account-a",other="account-b";
 assert.equal(await directoryReady(owner),false);
 await startDirectoryBuild(owner);
 const rows=Array.from({length:1000},(_,i)=>row("r"+i,"項目"+String(i).padStart(4,"0")));
 await writeDirectoryBranch(owner,"",rows);
 await writeDirectoryBranch(owner,"r12",[row("child","子倉庫")]);
 await writeDirectoryBranch(owner,"r12/child",[row("nested")]);
 await finishDirectoryBuild(owner);
 assert.equal(await directoryReady(owner),true);
 assert.equal(await directoryReady(other),false);
 const p=await directoryPage(owner,"",250,15);
 assert.equal(p.total,1000);assert.equal(p.rows.length,15);assert.equal(p.rows[0].id,"r250");
 assert.equal("avatar" in p.rows[0],false);assert.equal("messages" in p.rows[0],false);
 assert.equal((await directoryNode(owner,"r12")).childCount,1);
 assert.equal((await directoryPage(owner,"",0,10,"項目001")).total,10);
 await applyDirectoryChange(owner,"r12","create",row("another","新增"));
 assert.equal((await directoryNode(owner,"r12")).childCount,2);
 await applyDirectoryChange(owner,"r12","update",row("child","重新命名"));
 assert.equal((await directoryNode(owner,"child")).childCount,1);
 await applyDirectoryChange(owner,"r12","order",["another","child"]);
 assert.deepEqual((await directoryPage(owner,"r12",0,10)).rows.map(r=>r.id),["another","child"]);
 await applyDirectoryChange(owner,"","delete",["r12"]);
 assert.equal(await directoryNode(owner,"nested"),null);
 assert.equal(await directoryNode(owner,"child"),null);
 assert.equal((await directoryPage(owner,"",12,1)).rows[0].id,"r13");
 assert.equal((await directoryPage(owner,"",0,1)).total,999);
 await invalidateDirectory(owner);
 await assert.rejects(directoryPage(owner,"",0,1),/index_not_ready/);
 await startDirectoryBuild(owner);await writeDirectoryBranch(owner,"",[row("fresh")]);await finishDirectoryBuild(owner);
 assert.equal((await directoryPage(owner,"",0,1)).rows[0].id,"fresh");
 assert.equal(await directoryNode(owner,"r999"),null);
});

test("management revision rejects stale or out-of-scope selections; move only changes the affected range",async()=>{
 const owner="management-owner";await startDirectoryBuild(owner);
 await writeDirectoryBranch(owner,"",Array.from({length:8},(_,i)=>row("a"+i)));
 await writeDirectoryBranch(owner,"a1",[row("b1")]);await finishDirectoryBuild(owner);
 let {revision}=await directoryPage(owner,"",0,1);
 assert.deepEqual(await directorySelectionIds(owner,"",{all:false,ids:["a2"]},revision),["a2"]);
 assert.deepEqual(await directorySelectionIds(owner,"",{all:true,ids:["a2","a3"]},revision),["a0","a1","a4","a5","a6","a7"]);
 await assert.rejects(directorySelectionIds(owner,"",{all:false,ids:["b1"]},revision),/manageOrderChanged/);
 await applyDirectoryChange(owner,"","move",{from:2,count:2,to:5});
 await assert.rejects(directoryIds(owner,"",revision),/manageOrderChanged/);
 ({revision}=await directoryPage(owner,"",0,1));
 assert.deepEqual(await directoryIds(owner,"",revision),["a0","a1","a4","a5","a6","a2","a3","a7"]);
 assert.equal((await directoryNode(owner,"a1")).childCount,1);
 assert.deepEqual(await directoryIds(owner,"a1",revision),["b1"]);
 await applyDirectoryChange(owner,"","move",{from:5,count:2,to:1});
 ({revision}=await directoryPage(owner,"",0,1));
 assert.deepEqual(await directoryIds(owner,"",revision),["a0","a2","a3","a1","a4","a5","a6","a7"]);
});

test("staged generation preserves previous rows, fences concurrent edits and atomically commits",async()=>{
 const owner="generation-owner";let gen=await startDirectoryBuild(owner);await writeDirectoryBranch(owner,"",[row("old")]);await finishDirectoryBuild(owner,gen);
 gen=await startDirectoryBuild(owner);await writeDirectoryBranch(owner,"",[row("new")]);assert.equal((await directoryPage(owner,"",0,1)).rows[0].id,"old");await applyDirectoryChange(owner,"","create",row("concurrent"));await assert.rejects(finishDirectoryBuild(owner,gen),/index_build_changed/);await discardDirectoryBuild(owner,gen);assert.equal((await directoryPage(owner,"",0,10)).total,2);
 gen=await startDirectoryBuild(owner);await writeDirectoryBranch(owner,"",[row("new"),row("concurrent")]);const retired=await finishDirectoryBuild(owner,gen);await reclaimDirectoryGeneration(owner,retired.generation);assert.deepEqual((await directoryPage(owner,"",0,10)).rows.map(x=>x.id),["new","concurrent"]);assert.equal(await directoryNode(owner,"old"),null);
});

test("same repository ID in different branches does not abort the index or resolve ambiguously",async()=>{
 const owner="duplicate-path",gen=await startDirectoryBuild(owner);
 await writeDirectoryBranch(owner,"",[row("a"),row("b")]);
 await writeDirectoryBranch(owner,"a",[row("copy","First")]);
 await writeDirectoryBranch(owner,"b",[row("copy","Second")]);
 await finishDirectoryBuild(owner,gen);
 assert.equal(await directoryNode(owner,"copy"),null);
 assert.equal((await directoryNode(owner,"copy","a")).name,"First");
 assert.equal((await directoryNode(owner,"copy","b")).name,"Second");
 const {revision}=await directoryPage(owner,"a",0,10);
 assert.deepEqual(await directorySelectionIds(owner,"a",{all:false,ids:["copy"]},revision),["copy"]);
 await applyDirectoryChange(owner,"a","delete",["copy"]);
 assert.equal((await directoryNode(owner,"copy","b")).name,"Second");
});

test("repair reuses only matching branches, keeps unrelated cached rows, and fences stale builds",async()=>{
 const cache=await import("../table-directory-index.js");
 const owner="repair-cache-branch";await startDirectoryBuild(owner);await writeDirectoryBranch(owner,"",[row("a"),row("b"),row("c")]);await writeDirectoryBranch(owner,"a",[row("x")]);await writeDirectoryBranch(owner,"b",[row("y")]);await writeDirectoryBranch(owner,"c",[row("untouched")]);await finishDirectoryBuild(owner);
 const initial=await directoryPage(owner,"",0,10),staged=await startDirectoryBuild(owner);
 assert.equal(await cache.verifyRecoveredDirectory(owner,[{path:"a",rows:[row("x")]},{path:"b",rows:[row("y")]}]),true);
 assert.equal((await directoryNode(owner,"untouched")).id,"untouched");
 await assert.rejects(finishDirectoryBuild(owner,staged),/index_build_changed/);
 await assert.rejects(directoryIds(owner,"",initial.revision),/manageOrderChanged/);
 assert.equal(await cache.verifyRecoveredDirectory(owner,[{path:"a",rows:[row("different")]}]),false);
});
