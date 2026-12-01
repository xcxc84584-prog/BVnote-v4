import test from "node:test";
import assert from "node:assert/strict";
import {ForegroundGuard,readRateKBps,frameSlice,prefetchLimit} from "../foreground-performance.js";
import {CORE} from "../linkcore.js";
test("foreground guard extends but never shortens protection",()=>{let now=0;const g=new ForegroundGuard(()=>now);g.protect(300);now=50;g.protect(150);assert.equal(g.remaining(),250);now=300;assert.equal(g.remaining(),0)});
test("file access rate rejects unreliable sub-millisecond durations",()=>{assert.equal(readRateKBps(1024,0),null);assert.equal(readRateKBps(1024,100),10);assert.equal(readRateKBps(-1,100),null)});
test("mobile metrics use explicit throughput and frame units",()=>{assert.equal(CORE.performance.units.imageReadKBps,"KB/s");assert.equal(CORE.performance.units.interactionFrameFPS,"FPS");assert.ok(CORE.performance.metrics.includes("repositoryRenderMs"))});

test("frame slices stop at elapsed budget and allow at least one row",()=>{let now=0;const slice=frameSlice(1,()=>now);assert.equal(slice.take(),true);now=CORE.performance.foreground.frameSliceMs[0];assert.equal(slice.take(),false)});
test("frame slices respect level row limits",()=>{const slice=frameSlice(1,()=>0);for(let i=0;i<CORE.performance.foreground.rowBatchMax[0];i++)assert.equal(slice.take(),true);assert.equal(slice.take(),false)});
test("prefetch limit adapts without exceeding normal cap",()=>{assert.equal(prefetchLimit(1,8),2);assert.equal(prefetchLimit(1,1),1);assert.equal(prefetchLimit(5,8),8)});
