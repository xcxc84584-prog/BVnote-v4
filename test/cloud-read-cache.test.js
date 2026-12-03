import test from "node:test";
import assert from "node:assert/strict";
import {CloudReadCache} from "../cloud-read-cache.js";
import {validProbeMemory} from "../storage.js";
import {CORE} from "../linkcore.js";
test("cache expires, bounds entries and rejects late fills",()=>{let now=0;const c=new CloudReadCache({ttlMs:10,maxEntries:2,clock:()=>now});c.put("a",1);c.put("b",2);assert.equal(c.get("a"),1);c.put("c",3);assert.equal(c.get("b"),undefined);now=10;assert.equal(c.get("a"),undefined);const old=c.epoch;c.clear();c.put("late",5,old);assert.equal(c.get("late"),undefined)});
test("probe memory uses independent schema, root identity and expiry",()=>{const now=1000,result={create:true,read:true,update:true,deleteFile:true,deleteDirectory:true,errors:[]},saved={identity:"a",schema:CORE.storageProvider.cache.probeSchema,checkedAt:now,result};assert.equal(validProbeMemory(saved,"a",now),true);assert.equal(validProbeMemory(saved,"b",now),false);assert.equal(validProbeMemory(saved,"a",now+CORE.storageProvider.cache.probeMaxAgeMs),false);assert.equal(validProbeMemory({...saved,result:{...result,update:false}},"a",now),false)});
