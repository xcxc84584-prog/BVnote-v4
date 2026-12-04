import test from "node:test";import assert from "node:assert/strict";import {filterEntries} from "../workspace.js";
test("workspace filters keep image, file and pinned views distinct",()=>{const rows=[{kind:"text",text:"hello",pinned:true,createdAt:"2026-11-30T01:00:00Z"},{kind:"file",name:"a.png",mime:"image/png",pinned:false},{kind:"file",name:"b.pdf",mime:"application/pdf",pinned:true}];assert.equal(filterEntries(rows,"images","keyword").length,1);assert.equal(filterEntries(rows,"files","keyword").length,1);assert.equal(filterEntries(rows,"favorites","keyword").length,2);assert.equal(filterEntries(rows,"chat","file").length,2)});

test("empty search and preordered filtering preserve order without mutating the source",()=>{const rows=[{id:"b",kind:"text",text:"HELLO",createdAt:"2026-11-30T02:00:00Z"},{id:"a",kind:"text",text:"hello",createdAt:"2026-11-30T01:00:00Z"}];assert.deepEqual(filterEntries(rows,"chat","keyword","HeLLo").map(r=>r.id),["a","b"]);assert.deepEqual(filterEntries(rows,"chat","keyword","", "", "", "",true).map(r=>r.id),["b","a"]);assert.deepEqual(filterEntries(rows,"chat","time","","2026-11-29","2026-12-01").map(r=>r.id),["a","b"]);assert.equal(rows[0].id,"b")});

test("message layout role uses structured metadata and leaves legacy or user text untouched",async()=>{
 const {messageRole}=await import("../message-role.js");
 const content="[Agent] exact original";
 const legacy={kind:"text",text:content};
 assert.equal(messageRole(legacy),"user");
 assert.equal(messageRole({...legacy,role:"user"}),"user");
 assert.equal(messageRole({...legacy,role:"agent"}),"agent");
 assert.equal(messageRole({...legacy,role:"future"}),"user");
 assert.equal(messageRole({kind:"file",role:"agent"}),"agent");
 assert.equal(messageRole({kind:"text",role:"system"}),"system");
 assert.equal(legacy.text,content);
});
