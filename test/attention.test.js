import test from "node:test";
import assert from "node:assert/strict";
import {createAttention} from "../attention.js";
test("hints are independent and persist across reloads",()=>{const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};const a=createAttention(()=>storage);for(const id of ["repoAdd","settings","language"])assert.equal(a.seen(id),false);a.dismiss("repoAdd");const b=createAttention(()=>storage);assert.equal(b.seen("repoAdd"),true);assert.equal(b.seen("settings"),false);b.dismiss("settings");assert.equal(b.seen("language"),false);b.dismiss("language");for(const id of ["repoAdd","settings","language"])assert.equal(createAttention(()=>storage).seen(id),true)});
test("blocked storage falls back to memory",()=>{const a=createAttention(()=>{throw Error("blocked")});assert.equal(a.seen("language"),false);a.dismiss("language");assert.equal(a.seen("language"),true);assert.equal(a.seen("settings"),false)});
