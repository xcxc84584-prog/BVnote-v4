import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("database dock and responsive search retain all controls",()=>{const h=read("database/index.html"),js=read("database/admin.js"),css=read("database/admin.css");const ids=[...h.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);for(const m of js.matchAll(/\$\("([\w-]+)"\)/g))assert.ok(ids.includes(m[1]),m[1]);assert.match(h,/<nav id="dock"/);assert.doesNotMatch(h,/id="sidebar"|id="sideToggle"/);assert.match(css,/#dock\{position:fixed/);assert.match(css,/@media\(max-width:640px\)/);execFileSync(process.execPath,["--check",fileURLToPath(new URL("../database/admin.js",import.meta.url))])});
test("login has no telemetry checkbox; journal retains disclosure and opt-out",()=>{const h=read("index.html"),js=read("app.js"),sync=read("journal-sync.js");assert.doesNotMatch(h,/id="remoteConsent"/);assert.match(h,/id="remoteSync"/);assert.match(h,/data-t="remoteConsent"/);assert.match(js,/if\(remoteEnabled\(profile.sub\)\)void connectRemote/);assert.match(sync,/getItem\(optOutKey\(sub\)\)!=="1"/)});
