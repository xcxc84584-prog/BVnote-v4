import test from "node:test";
import assert from "node:assert/strict";
import {makeArtifact,makeZip,inspectZip,crc32,imagePdf,safeFilename} from "../agent-artifacts.js";
import {CORE} from "../linkcore.js";
const C=CORE.agentAPI.ai;
test("C++ source is an actual UTF-8 attachment, not a markdown answer",async()=>{
 const content="// 中文\nint main(){return 0;}\n";
 const a=await makeArtifact({name:"main.cpp",content});
 assert.equal(a.name,"main.cpp");assert.equal(a.blob.type,"text/x-c++");assert.equal(await a.blob.text(),content);
 for(const name of ["../x.cpp","a/b.cpp","a\\b.cpp","CON.txt","x.txt\u0000","x.txt "])assert.throws(()=>safeFilename(name),/invalid_filename/);
 await assert.rejects(makeArtifact({name:"evil.exe",content:"x"}),/unsupported_artifact/);
 await assert.rejects(makeArtifact({name:"large.txt",content:"a".repeat(C.artifactChars+1)}),/artifact_text_limit/);
});
test("ZIP is a valid store archive with UTF-8 names, CRC and source attachments",async()=>{
 assert.equal(crc32(new TextEncoder().encode("123456789")),0xcbf43926);
 const a=await makeArtifact({name:"project.zip",entries:[{name:"main.cpp",content:"int main(){}"},{name:"說明.md",source_id:"x"}]},{readSource:async id=>{assert.equal(id,"x");return new Blob(["# 中文"])}});
 const bytes=new Uint8Array(await a.blob.arrayBuffer()),v=new DataView(bytes.buffer);
 assert.equal(v.getUint32(0,true),0x04034b50);assert.equal(v.getUint32(bytes.length-22,true),0x06054b50);
 assert.equal(a.blob.type,"application/zip");
 assert.deepEqual((await inspectZip(a.blob)).items.map(x=>x.name),["main.cpp","說明.md"]);
 assert.equal((await inspectZip(a.blob,{member:"說明.md"})).text,"# 中文");
 await assert.rejects(makeArtifact({name:"project.zip",entries:[{name:"../evil.cpp",content:"x"}]}),/invalid_filename/);
 assert.throws(()=>makeZip([{name:"a.txt",content:"x"},{name:"A.txt",content:"y"}]),/duplicate_filename/);
 bytes[30+"main.cpp".length]^=1;
 await assert.rejects(inspectZip(new Blob([bytes]),{member:"main.cpp"}),/invalid_archive/);
});
test("PDF assembler produces real PDF syntax and byte-accurate cross references",async()=>{
 const blob=imagePdf([{width:1,height:1,bytes:new Uint8Array([255,216,255,217])},{width:1,height:1,bytes:new Uint8Array([255,216,255,217])}]);
 const b=new Uint8Array(await blob.arrayBuffer()),ascii=Buffer.from(b).toString("latin1");
 assert.equal(blob.type,"application/pdf");assert.ok(ascii.startsWith("%PDF-1.4"));
 assert.match(ascii,/\/Count 2/);
 const xref=Number(ascii.match(/startxref\n(\d+)/)[1]);assert.equal(ascii.slice(xref,xref+4),"xref");
 const lines=ascii.slice(xref).split("\n");for(let i=1;i<=8;i++){const p=Number(lines[2+i].slice(0,10));assert.ok(ascii.slice(p).startsWith(i+" 0 obj"))}
 const a=await makeArtifact({name:"notes.pdf",content:"中文"},{pdf:async s=>{assert.equal(s,"中文");return blob}});
 assert.equal(a.blob,blob);await assert.rejects(makeArtifact({name:"bad.pdf",entries:[]}),/invalid_argument/);
});
