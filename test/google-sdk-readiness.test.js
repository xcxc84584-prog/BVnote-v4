import test from "node:test";
import assert from "node:assert/strict";
import {googleReady,prepareGoogle,signIn} from "../auth.js?v=0072";
test("SDK missing is distinguished from missing config",async()=>{delete globalThis.google;assert.equal(googleReady(),false);await assert.rejects(signIn(),{message:"authSdkFailed"})});
test("concurrent callers share SDK load and readiness",async()=>{delete globalThis.google;let count=0;globalThis.document={createElement(){return {remove(){}}},head:{append(script){count++;queueMicrotask(()=>{globalThis.google={accounts:{oauth2:{initTokenClient(){}}}};script.onload()})}}};try{const a=prepareGoogle(),b=prepareGoogle();assert.equal(a,b);await a;assert.equal(googleReady(),true);await prepareGoogle();assert.equal(count,1)}finally{delete globalThis.google;delete globalThis.document}});
