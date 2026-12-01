import test from "node:test";
import assert from "node:assert/strict";
import {ForegroundGuard,readRateKBps} from "../foreground-performance.js";
import {CORE} from "../linkcore.js";
test("foreground guard extends but never shortens protection",()=>{let now=0;const g=new ForegroundGuard(()=>now);g.protect(300);now=50;g.protect(150);assert.equal(g.remaining(),250);now=300;assert.equal(g.remaining(),0)});
test("file access rate rejects unreliable sub-millisecond durations",()=>{assert.equal(readRateKBps(1024,0),null);assert.equal(readRateKBps(1024,100),10);assert.equal(readRateKBps(-1,100),null)});
test("mobile metrics use explicit throughput and frame units",()=>{assert.equal(CORE.performance.units.imageReadKBps,"KB/s");assert.equal(CORE.performance.units.interactionFrameFPS,"FPS");assert.ok(CORE.performance.metrics.includes("repositoryRenderMs"))});
