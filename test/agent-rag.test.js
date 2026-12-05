import test from "node:test";
import assert from "node:assert/strict";
import {CORE} from "../linkcore.js";
import {createChatAgentAPI,toolsForChat} from "../chat-agent-tools.js";
import {blobRagSource,createRagSource,readRag,searchRag,jsonSummary} from "../agent-rag.js";
import {planCommand} from "../cli/cluster.mjs";
const C=CORE.agentAPI.ai;
test("182 KB+ JSON attachment is readable and exact full-file aggregation is available",async()=>{
 const events=Array.from({length:3500},(_,i)=>({event:i%2?"click":"open",message:"使用者行為記錄 "+i+" 🧪"}));
 const text=JSON.stringify({events}),blob=new Blob([text],{type:"application/json"});assert.ok(blob.size>182000);
 const api=createChatAgentAPI({rows:[{id:"log",kind:"file",name:"log.json",mime:blob.type,size:blob.size}],readAttachment:async()=>blob});
 let offset=0,whole="";do{const r=await api.call("read_attachment",{id:"log",offset});whole+=r.text;offset=r.next}while(offset!==null);assert.equal(whole,text);
 const structure=await api.call("rag_json_summary",{id:"log"});assert.equal(structure.fields[0].count,3500);
 const stats=await api.call("rag_json_summary",{id:"log",pointer:"/events",groupBy:"/event"});assert.equal(stats.count,3500);assert.equal(stats.complete,true);assert.deepEqual(stats.groups.map(x=>x.count),[1750,1750]);
 assert.ok(toolsForChat(false,false).some(t=>t.name==="rag_json_summary"));await assert.rejects(api.call("rag_read",{id:"other"}),/not_found/);
});
test("UTF-8 byte chunks preserve emoji and Chinese exactly, reject mid-codepoint offsets",async()=>{
 const text="a".repeat(C.ragChunkBytes-1)+"🧪中文"+"z".repeat(C.ragChunkBytes)+"\n";const source=blobRagSource(new Blob([text]));let offset=0,whole="";do{const r=await readRag(source,{offset});whole+=r.text;offset=r.next}while(offset!==null);assert.equal(whole,text);await assert.rejects(readRag(source,{offset:C.ragChunkBytes}),/invalid_utf8_offset/);
});
test("search provides matching excerpt and exact scan coverage over multiple pages",async()=>{
 const text="alpha ".repeat(Math.ceil(C.ragScanBytes/6))+" UNIQUE 使用者登入 "+"beta ".repeat(2000);
 const source=blobRagSource(new Blob([text]));const first=await searchRag(source,{query:"使用者登入"});assert.ok(first.next!==null);assert.equal(first.complete,false);const second=await searchRag(source,{query:"使用者登入",offset:first.next});assert.equal(second.next,null);assert.equal(second.scannedEnd,source.size);assert.ok(second.hits.some(h=>h.text.includes("使用者登入")));
});
test("source checks authority and rejects inconsistent file version",async()=>{
 const data=new TextEncoder().encode("x".repeat(C.ragChunkBytes*3));let reads=0,active=true;
 const source=createRagSource({size:data.length,guard:()=>{if(!active)throw Error("scope_expired")},read:async(offset,length)=>({size:data.length,version:String(++reads),bytes:data.slice(offset,offset+length)})});
 await assert.rejects(searchRag(source,{query:"x"}),/file_changed/);active=false;await assert.rejects(readRag(source,{}),/scope_expired/);
});
test("CLI RAG uses authenticated existing MCP transport",()=>{const p=planCommand(["rag","summary","device",'{"id":"file","pointer":"/events","groupBy":"/event"}']);assert.equal(p.args[0],"repo_rag_json_summary");assert.equal(JSON.parse(p.args[1]).deviceId,"device");assert.throws(()=>planCommand(["rag","unknown","device"]))});
