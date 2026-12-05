import test from "node:test";
import assert from "node:assert/strict";
import {decodePsBytes,makePsRecord} from "../tools/ps-pair-agent.mjs";
test("PS output decodes UTF-8, UTF-16 BOM and Big5",()=>{
 assert.equal(decodePsBytes(Buffer.from("書籍")).text,"書籍");
 assert.equal(decodePsBytes(Buffer.concat([Buffer.from([255,254]),Buffer.from("書籍","utf16le")])).text,"書籍");
 assert.equal(decodePsBytes(Buffer.from([0xa4,0xa4]),"big5").text,"中");
});
test("PS record separates streams, handles multibyte chunks and masks credentials",()=>{
 const b=Buffer.from("書籍");const r=makePsRecord({id:"test",command:"token=secret123",state:"completed",started:1,ended:3,exitCode:0,output:[{stream:"stdout",data:b.subarray(0,2)},{stream:"stderr",data:Buffer.from("Bearer secret123")},{stream:"stdout",data:b.subarray(2)}]},"big5");
 assert.equal(r.streams[0].text,"書籍");assert.equal(r.streams[1].text,"Bearer [REDACTED]");assert.equal(r.command,"token=[REDACTED]");
});
