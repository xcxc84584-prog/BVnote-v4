import test from "node:test";
import assert from "node:assert/strict";
import {createCloudTask} from "../cloud-task.js";
test("cancel is idempotent and prevents later commit",()=>{let now=0;const events=[],t=createCloudTask({chainId:"test",clock:()=>now,record:(...args)=>events.push(args)});assert.equal(t.cancel(),true);assert.equal(t.cancel(),false);assert.throws(()=>t.check(),{name:"AbortError"});assert.throws(()=>t.seal(),{name:"AbortError"});now=25;t.finish();assert.equal(events[1][2].durationMs,25);assert.equal(t.state,"finished")});
test("sealed commit cannot be interrupted",()=>{const t=createCloudTask();t.seal();assert.equal(t.cancel(),false);assert.equal(t.signal.aborted,false);t.finish();assert.equal(t.state,"finished")});
