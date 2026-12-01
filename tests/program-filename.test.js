import test from "node:test";
import assert from "node:assert/strict";
import {TextIndex} from "../text-index.js";
for(const [name,source,lang,symbol] of [
 ["main.cpp","int main() {\n return 0;\n}","cpp","main"],
 ["main.h","class Example {\n};","cpp","Example"],
 ["main.py","def hello():\n return 1","python","hello"]
])test("logical filename restores outline and syntax: "+name,async()=>{
 const file=new Blob([source]);Object.defineProperty(file,"name",{value:"550e8400-e29b-41d4-a716-446655440000"});
 const index=new TextIndex(file,name);await index.scan();
 assert.equal(index.language,lang);assert.equal(index.program,true);
 assert.ok(index.symbols.some(s=>s.title===symbol));
 const block=await index.block(0);assert.ok(block.parsed.flat().some(t=>t.role==="keyword"||t.role==="type"));
});
test("logical plain filename takes precedence over physical extension",async()=>{
 const file=new Blob(["int x;"]);Object.defineProperty(file,"name",{value:"internal.cpp"});
 const index=new TextIndex(file,"readme.txt");await index.scan();assert.equal(index.language,"plain");assert.equal((await index.block(0)).parsed,null)
});
