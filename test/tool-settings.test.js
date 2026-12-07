import test from "node:test";
import assert from "node:assert/strict";
import {createCapacityWriter} from "../agent-workspace/tool-settings.js";
import {renderAgentManual} from "../scripts/agent-manual.mjs";
import {readFileSync} from "node:fs";
import {CORE} from "../linkcore.js";
import {CTL_REGISTRY} from "../agent-toolbox.js";
test("capacity changes coalesce and latest value wins during slow request",async()=>{const calls=[],resolvers=[];let shown;const w=createCapacityWriter({delay:10000,valid:()=>true,send:n=>{calls.push(n);return new Promise(resolve=>resolvers.push(()=>resolve({capacity:n})))},onValue:n=>shown=n});w.reset(4);w.update(5);w.update(6);w.flush();await Promise.resolve();assert.deepEqual(calls,[6]);w.update(10);w.update(14);resolvers.shift()();await new Promise(r=>setImmediate(r));assert.deepEqual(calls,[6,14]);assert.equal(shown,14);resolvers.shift()();await w.settle();assert.equal(shown,14);w.cancel()});
test("manual matches website version and current registry, no stale generated content",()=>{const text=readFileSync(new URL("../docs/agent-manual.md",import.meta.url),"utf8");assert.match(text,new RegExp("^Manual-Version: "+CORE.version.replaceAll(".","\\.")+"$","m"));assert.equal(text.replaceAll("\r\n","\n"),renderAgentManual(CORE.version));for(const t of CTL_REGISTRY)assert.ok(text.includes(t.key))});

test("capacity writer rolls back rejected setting and never sends after context invalidation",async()=>{let shown,errors=0,valid=true;const calls=[],w=createCapacityWriter({delay:10000,valid:()=>valid,send:async n=>{calls.push(n);throw Error("denied")},onValue:n=>shown=n,onError:()=>errors++});w.reset(4);w.update(7);w.flush();await w.settle();assert.equal(shown,4);assert.equal(errors,1);w.update(9);valid=false;w.flush();w.cancel();assert.deepEqual(calls,[7])});
