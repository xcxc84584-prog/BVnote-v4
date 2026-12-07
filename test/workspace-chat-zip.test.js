import test from "node:test";
import assert from "node:assert/strict";
import {makeZip,zipBlobEntry} from "../agent-artifacts.js";
import {readChatZip} from "../workspace-chat-zip.js";
const base={schema:1,id:"a",kind:"text",role:"agent",agentName:"Agent",createdAt:"2026-01-01T00:00:00.000Z",pinned:true,text:"測試"};
async function archive(messages,extra=[]){const manifest=await zipBlobEntry("chat.json",new Blob([JSON.stringify({chat:"Test",messages})]),()=>true);return makeZip([manifest,...extra])}
test("native chat ZIP round trip preserves roles, text and binary attachment",async()=>{
 const bytes=new Uint8Array([0,255,16]),member=await zipBlobEntry("1-test.bin",new Blob([bytes]),()=>true);
 const file={...base,id:"b",kind:"file",name:"test.bin",mime:"application/octet-stream",size:3,archiveName:member.name};
 const rows=await readChatZip(await archive([base,file],[member]));
 assert.equal(rows[0].row.text,"測試");assert.equal(rows[0].row.role,"agent");assert.equal(rows[0].row.pinned,true);assert.equal(rows[0].row.id,undefined);
 assert.deepEqual(new Uint8Array(await rows[1].file.arrayBuffer()),bytes);
});
test("reject missing attachments and duplicate IDs before writes",async()=>{
 await assert.rejects(readChatZip(await archive([base,base])));
 await assert.rejects(readChatZip(await archive([{...base,kind:"file",name:"a",mime:"",size:1,archiveName:"missing"}])));
});
test("reject CRC corruption and cancellation",async()=>{
 const data=new Uint8Array(await (await archive([base])).arrayBuffer());data[39]^=1;
 await assert.rejects(readChatZip(new Blob([data])));
 await assert.rejects(readChatZip(await archive([base]),{valid:()=>false}));
});
