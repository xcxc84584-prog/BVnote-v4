import test from "node:test";import assert from "node:assert/strict";import {validScope,driveQuery,seal,open} from "../drive-oauth.js";
test("scope validation",()=>{assert.equal(validScope("root"),true);assert.equal(validScope("repo_12345678-1234-1234-1234-123456789abc"),true);assert.equal(validScope("x'"),false);assert.throws(()=>driveQuery("x'"));});
test("encrypted refresh credentials are owner bound",async()=>{const e={DRIVE_TOKEN_KEY:btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))};const cipher=await seal(e,"a","secret");assert.notEqual(cipher,"secret");assert.equal(await open(e,"a",cipher),"secret");await assert.rejects(open(e,"b",cipher));});

import {callback} from "../drive-oauth.js";
test("callback diagnostics do not echo OAuth secrets",async()=>{const response=await callback(new Request("https://example.com/callback?code=SECRET"),{},()=>{throw Error("not reached")});assert.equal(response.status,303);const location=new URL(response.headers.get("Location"));assert.match(location.searchParams.get("driveDiagnostic"),/^CONFIG-MISSING-[a-f0-9]{8}$/);assert.ok(!location.href.includes("SECRET"))});
