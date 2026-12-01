import test from "node:test";
import assert from "node:assert/strict";
import {CORE} from "../linkcore.js?v=0069";
import {TextIndex,isTextFile} from "../text-index.js";
import {externalBrowserUrl,chromeIntentUrl,hasExternalAttempt,validatedRedirect,inspectBrowser} from "../browser-compat.js";
const C=CORE.textViewer;
function file(parts,name="example.txt"){const b=new Blob(parts);Object.defineProperty(b,"name",{value:name});return b}
async function indexed(parts,name){const i=new TextIndex(file(parts,name));await i.scan();return i}
test("mixed newline styles and trailing empty line",async()=>{const i=await indexed(["a\r\nb\rc\n"]);assert.equal(i.total,4);assert.deepEqual((await i.block(0)).lines,["a","b","c",""])});
test("empty file",async()=>{const i=await indexed([""]);assert.equal(i.total,1);assert.deepEqual((await i.block(0)).lines,[""])});
test("CRLF across read and sparse-index boundary",async()=>{const prefix="x\n".repeat(C.indexStride-1);const s=prefix+"z".repeat(C.chunkBytes-prefix.length-1)+"\r\nlast";const i=await indexed([s]);assert.equal(i.total,C.indexStride+1);assert.equal(i.offsets[1],C.chunkBytes+1);assert.deepEqual((await i.block(1)).lines,["last"]);assert.equal((await i.block(1)).hit,true)});
test("UTF16 BOM",async()=>{for(const be of [false,true]){const a=[...(be?[254,255]:[255,254])];for(const ch of "甲\r\n乙")a.push(...(be?[ch.charCodeAt(0)>>8,ch.charCodeAt(0)&255]:[ch.charCodeAt(0)&255,ch.charCodeAt(0)>>8]));const i=await indexed([Uint8Array.from(a)]);assert.deepEqual((await i.block(0)).lines,["甲","乙"])}});
test("bounded line and cache",async()=>{const i=await indexed(["x".repeat(C.maxLineBytes+100)+"\n"+"a\n".repeat(C.indexStride*C.cacheBlocks*2)]);assert.ok((await i.block(0)).lines[0].endsWith(" …"));for(let n=0;n<i.offsets.length;n++)await i.block(n);assert.ok(i.cache.size<=C.cacheBlocks);assert.ok(i.cacheBytes<=C.cacheBytes)});
test("program symbols and file type",async()=>{const i=await indexed(["def hello():\n    pass\nclass World:\n    pass"],"example.py");assert.deepEqual(i.symbols,[{line:1,title:"hello"},{line:3,title:"World"}]);assert.equal(isTextFile({kind:"file",name:"main.cpp"}),true);assert.equal(isTextFile({kind:"file",name:"archive.zip"}),false)});
test("redirect validation and repeated LINE attempt",()=>{const base=CORE.auth.appUrl,external=externalBrowserUrl(base,base);assert.equal(hasExternalAttempt(external),true);assert.equal(externalBrowserUrl(external,base),external);assert.throws(()=>validatedRedirect("https://evil.example/",base));assert.throws(()=>validatedRedirect(base+"other",base));assert.throws(()=>validatedRedirect(base.replace("https:","http:"),base));assert.match(chromeIntentUrl(base,base),/^intent:\/\//);assert.equal(inspectBrowser({userAgent:"Android Line/14",secureContext:true,directoryPicker:true}).reason,"embedded")});
