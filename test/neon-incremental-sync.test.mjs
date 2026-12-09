import test from "node:test";
import assert from "node:assert/strict";
import {createNeonSync,hashBytes} from "../neon-incremental-sync.js";
const enc=new TextEncoder(),f=(id,version="v1",size=8)=>({id,name:id+".md",version,size,mimeType:"application/octet-stream"});
const make=request=>createNeonSync({request,pageSize:2,chunkBytes:4,maxDirectories:4,maxDirectoryEntries:20,maxBytes:64});
test("directory snapshots are followed by deltas and deletion tombstones, not complete reloads",async()=>{
 const calls=[];let phase=0;
 const sync=make(async(op,b)=>{calls.push(b);assert.equal(op,"list");if(b.since===undefined)return {revision:"1",files:[f("a"),f("b")],nextPageToken:null};if(phase===0)return {revision:"1",changes:[],hasMore:false};return {revision:"3",changes:[{id:"a",revision:"2",file:f("a","v2")},{id:"b",revision:"3",file:null}],hasMore:false}});
 assert.deepEqual((await sync.directory("dir")).map(x=>x.id),["a","b"]);
 await sync.directory("dir");phase=1;assert.deepEqual(await sync.directory("dir"),[f("a","v2")]);
 assert.deepEqual(calls,[{parentId:"dir",pageSize:2},{parentId:"dir",since:"1"},{parentId:"dir",since:"1"}]);
});
test("stale history resets one directory only",async()=>{let calls=0;const sync=make(async(op,b)=>{calls++;if(b.since!==undefined)return {reset:true,revision:"9"};return {files:[f("a","v"+calls)],revision:String(calls),nextPageToken:null}});await sync.directory("a");const v=await sync.directory("a");assert.equal(v[0].version,"v3");assert.equal(calls,3)});
test("range reads cache verified chunks and a changed version transfers changed chunks only",async()=>{
 let content="abcdefgh",transferred=0;const calls=[];
 const sync=make(async(op,b)=>{assert.equal(op,"download_chunk");calls.push(b);const data=enc.encode(content.slice(b.offset,b.offset+b.length)),hash=await hashBytes(data),unchanged=hash===b.ifHash;if(!unchanged)transferred+=data.length;return {id:b.id,version:b.version,offset:b.offset,nextOffset:b.offset+data.length,total:8,done:b.offset+data.length===8,hash,...(unchanged?{unchanged:true}:{content:Buffer.from(data).toString("base64")})}});
 assert.equal(await (await sync.range(f("a"),0,4)).text(),"abcd");assert.equal(calls.length,1);assert.equal(await (await sync.range(f("a"),1,2)).text(),"bc");assert.equal(calls.length,1);
 assert.equal(await (await sync.range(f("a"),0,8)).text(),"abcdefgh");assert.equal(transferred,8);
 content="abcdWXYZ";assert.equal(await (await sync.range(f("a","v2"),0,8)).text(),"abcdWXYZ");assert.equal(transferred,12);
 assert.ok(calls.at(-2).ifHash);assert.ok(calls.at(-1).ifHash);sync.clear();await sync.range(f("a","v2"),0,4);assert.equal(transferred,16);
});
test("corrupt server chunk is rejected rather than cached",async()=>{const sync=make(async(op,b)=>({id:b.id,version:b.version,offset:0,nextOffset:4,total:8,done:false,hash:"0".repeat(64),content:"YWJjZA=="}));await assert.rejects(sync.range(f("a"),0,4),/invalid_chunk_hash/)});
