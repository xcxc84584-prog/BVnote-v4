import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("repository management button sits immediately before settings",()=>{
 const source=readFileSync(new URL("../repository-ui.js",import.meta.url),"utf8");
 assert.ok(source.includes('$("settings").before($("repoAdd"));navLabels();'));
});
