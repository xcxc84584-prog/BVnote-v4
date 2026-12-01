import test from "node:test";
import assert from "node:assert/strict";
import {ForegroundGuard,readRateKBps,frameSlice,prefetchLimit,sameBranchRows,noteFramePressure,effectiveRenderLevel} from "../foreground-performance.js";
import {CORE} from "../linkcore.js";
test("foreground guard extends but never shortens protection",()=>{let now=0;const g=new ForegroundGuard(()=>now);g.protect(300);now=50;g.protect(150);assert.equal(g.remaining(),250);now=300;assert.equal(g.remaining(),0)});
test("file access rate rejects unreliable sub-millisecond durations",()=>{assert.equal(readRateKBps(1024,0),null);assert.equal(readRateKBps(1024,100),10);assert.equal(readRateKBps(-1,100),null)});
test("mobile metrics use explicit throughput and frame units",()=>{assert.equal(CORE.performance.units.imageReadKBps,"KB/s");assert.equal(CORE.performance.units.interactionFrameFPS,"FPS");assert.ok(CORE.performance.metrics.includes("repositoryRenderMs"))});

test("frame slices stop at elapsed budget and allow at least one row",()=>{let now=0;const slice=frameSlice(1,()=>now);assert.equal(slice.take(),true);now=CORE.performance.foreground.frameSliceMs[0];assert.equal(slice.take(),false)});
test("frame slices respect level row limits",()=>{const slice=frameSlice(1,()=>0);for(let i=0;i<CORE.performance.foreground.rowBatchMax[0];i++)assert.equal(slice.take(),true);assert.equal(slice.take(),false)});
test("prefetch limit adapts without exceeding normal cap",()=>{assert.equal(prefetchLimit(1,8),2);assert.equal(prefetchLimit(1,1),1);assert.equal(prefetchLimit(5,8),8)});

test("identical branch metadata skips reconciliation, changes and reordering do not",()=>{const a={id:"a",name:"A",description:"",icon:"folder",updatedAt:"x"};const b={...a,id:"b"};assert.equal(sameBranchRows([a,b],[{...a},{...b}]),true);assert.equal(sameBranchRows([a,b],[b,a]),false);assert.equal(sameBranchRows([a],[{...a,name:"changed"}]),false);assert.equal(sameBranchRows([a],[{...a,avatar:new Uint8Array(1)}]),false)});
test("short pressure reduces effective rendering level without changing stored settings",()=>{const C=CORE.performance.foreground;assert.equal(noteFramePressure(C.shortGapMs,100),true);assert.equal(effectiveRenderLevel(3,101),2);assert.equal(effectiveRenderLevel(1,101),1);assert.equal(noteFramePressure(C.shortGapMs,102),false);assert.equal(effectiveRenderLevel(3,102+C.shortPressureHoldMs),3)});
