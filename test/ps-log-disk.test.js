import test from "node:test";
import assert from "node:assert/strict";
import {isPsLogRecord,psLogId,psLogInventory,readPsLogFile,removePsLogFiles,mergePsLogs} from "../ps-log-viewer.js";
const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",other="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",name="100-"+id+".json",name2="200-"+other+".json";
const row=(id,state="running",text="test")=>({id,psRecord:{type:"powershell",state,started:100,streams:[{stream:"stdout",text}]}});
function handle(value,stamp=1){let text=JSON.stringify(value);return {kind:"file",async getFile(){return {size:text.length,lastModified:stamp,text:async()=>text}}}}
function missing(){return Object.assign(new Error("missing"),{name:"NotFoundError"})}
test("PS log inventory selects all IDs including unloaded pages and deduplicates legacy records",()=>{const a=psLogInventory([row(id),{id:"chat"}],[[name,handle(row(id))],[name2,handle(row(other))],["other.json",handle({})]]);assert.equal(a.size,2);assert.deepEqual(a.get(id).names,[name]);assert.equal(a.get(id).legacy.id,id);assert.equal(a.get(other).legacy,null);assert.equal(psLogId("other.json"),null)});
test("PS log cache observes modifications to the same file and keeps unchanged records",async()=>{const c=new Map(),first=await readPsLogFile(name,handle(row(id)),c);assert.equal(first.row.psRecord.state,"running");const same=await readPsLogFile(name,handle(row(id)),c);assert.equal(same.bytes,0);assert.equal(same.row,first.row);const changed=await readPsLogFile(name,handle(row(id,"completed","new output"),2),c);assert.equal(changed.row.psRecord.state,"completed");assert.equal(changed.row.psRecord.streams[0].text,"new output");assert.notEqual(changed.bytes,0)});
test("PS log delete removes only validated selected files and does not touch neighboring files",async()=>{const entries=new Map([[name,handle(row(id,"completed"))],[name2,handle(row(other))],["chat.json",handle({id:"chat"})]]),dir={async getFileHandle(n){if(!entries.has(n))throw missing();return entries.get(n)},async removeEntry(n){entries.delete(n)}};await removePsLogFiles(dir,id,[name]);assert.deepEqual([...entries.keys()],[name2,"chat.json"]);await removePsLogFiles(dir,id,[name]);await assert.rejects(removePsLogFiles(dir,id,[name2]),/invalid_ps_log/);assert.ok(entries.has(name2));await assert.rejects(removePsLogFiles(dir,other,[name2]),/ps_log_active/);await assert.rejects(removePsLogFiles(dir,other,[name2],{valid:()=>false}),/scope_changed/);assert.ok(entries.has(name2));entries.set(name,handle({id,text:"chat"}));await assert.rejects(removePsLogFiles(dir,id,[name]),/invalid_ps_log/);assert.ok(entries.has(name))});
test("PS logs distinguish regular chat and prefer current disk records",()=>{assert.equal(isPsLogRecord({id,text:"chat"}),false);const out=mergePsLogs([row(id),{id:"chat"}],[row(id,"completed"),row(other)]);assert.equal(out.length,2);assert.equal(out.find(r=>r.id===id).psRecord.state,"completed")});

import {loadGlobalPsLogPages,reconcilePsLogContext,psLogFailureCode,psLogPermissionFailure} from "../ps-log-viewer.js";
test("global log remains bound to account and device across process reconnect",()=>{
 const a={id:"device",owner:"owner",base:"device",listGlobal:()=>{}};
 assert.equal(reconcilePsLogContext(a,{...a,listGlobal:()=>{}},true),a);
 assert.equal(reconcilePsLogContext(a,{...a,owner:"other"},true),null);
 assert.equal(reconcilePsLogContext(a,{...a,id:"other",base:"other"},true),null);
 const offline={...a,id:null,base:null};
 assert.equal(reconcilePsLogContext(offline,a,false),a);
 assert.equal(reconcilePsLogContext(offline,a,true),null);
});
test("global audit pagination advances across unreadable records, rejects malformed cursor, and can recover",async()=>{
 const first=row(id,"completed"),second=row(other,"completed");
 const offsets=[];
 const snapshot=await loadGlobalPsLogPages(async(offset,limit)=>{offsets.push(offset);return offset===0?{items:[first],total:3,next:2,unavailable:1}:{items:[second],total:3,next:null,unavailable:0}},4,2);
 assert.deepEqual(offsets,[0,2]);assert.equal(snapshot.unavailable,1);assert.equal(snapshot.rows.length,2);
 await assert.rejects(loadGlobalPsLogPages(async()=>({items:[],total:3,next:0}),4,2),/invalid_ps_log_cursor/);
 await assert.rejects(loadGlobalPsLogPages(async()=>{throw Error("local_agent_unavailable")},4,2),/local_agent_unavailable/);
 const recovered=await loadGlobalPsLogPages(async()=>({items:[first,second],total:2,next:null}),4,2);
 assert.equal(recovered.unavailable,0);assert.equal(recovered.rows.length,2);
 assert.equal(psLogFailureCode(Error("workspace_permission_required")),"workspace_permission_required");
 assert.equal(psLogPermissionFailure("workspace_permission_required"),true);assert.equal(psLogPermissionFailure("local_agent_unavailable"),false);
 assert.equal(psLogFailureCode(Error("private path or token")),"ps_log_read_failed");
});
