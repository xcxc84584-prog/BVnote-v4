import test from "node:test";
import assert from "node:assert/strict";
import {autonomyPolicy,readAutonomy,saveAutonomy,createLoopGuard} from "../agent-autonomy.js";
import {CORE} from "../linkcore.js";
test("eight centrally published levels and account scoped persistence",()=>{const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};assert.equal(CORE.agentAPI.autonomy.levels.length,8);assert.equal(readAutonomy("a",storage),1);assert.equal(saveAutonomy("a",8,storage),true);assert.equal(readAutonomy("a",storage),8);assert.equal(readAutonomy("b",storage),1);assert.equal(autonomyPolicy(99).level,1);assert.equal(autonomyPolicy(8).rounds,null);assert.equal(autonomyPolicy(8).loopProtection,false);assert.equal(autonomyPolicy(1).rounds,CORE.agentAPI.ai.toolRounds)});
test("periodic loop detection and canonical arguments",()=>{const g=createLoopGuard(autonomyPolicy(1));for(let i=0;i<5;i++)assert.equal(g.observe(i%2?"B":"A",{a:1,b:2},i%2),false);assert.equal(g.observe("B",{b:2,a:1},1),true)});
