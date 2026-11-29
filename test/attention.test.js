import test from "node:test";
import assert from "node:assert/strict";
import {createAttention} from "../attention.js";
test("repository persists but login hints reset on each visit",()=>{
 const data=new Map([["cluster-note.attention.settings","1"],["cluster-note.attention.language","1"]]);
 const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 const a=createAttention(()=>storage);
 assert.equal(a.seen("settings"),false);assert.equal(a.seen("language"),false);
 a.dismiss("repoAdd");a.dismiss("settings");assert.equal(a.seen("language"),false);
 a.dismiss("language");assert.equal(a.seen("settings"),true);assert.equal(a.seen("language"),true);
 a.enterLogin();assert.equal(a.seen("settings"),false);assert.equal(a.seen("language"),false);assert.equal(a.seen("repoAdd"),true);
 const b=createAttention(()=>storage);assert.equal(b.seen("repoAdd"),true);assert.equal(b.seen("settings"),false);assert.equal(b.seen("language"),false);
});
test("login hints do not access storage",()=>{let calls=0;const a=createAttention(()=>{calls++;throw Error("blocked")});a.dismiss("settings");a.dismiss("language");assert.equal(a.seen("settings"),true);a.enterLogin();assert.equal(a.seen("settings"),false);assert.equal(a.seen("language"),false);assert.equal(calls,0)});
test("blocked storage falls back to memory",()=>{const a=createAttention(()=>{throw Error("blocked")});assert.equal(a.seen("repoAdd"),false);a.dismiss("repoAdd");assert.equal(a.seen("repoAdd"),true);a.enterLogin();assert.equal(a.seen("repoAdd"),true)});
