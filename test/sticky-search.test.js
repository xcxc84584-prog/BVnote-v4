import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("search toolbars stick below responsive header and above virtual content",()=>{
 const css=read("style.css"),app=read("app.js");
 for(const selector of [".wsSearch","#repoToolbar"]){
  const rule=css.slice(css.indexOf(selector+"{")).split("}")[0];
  assert.match(rule,/position:sticky/);
  assert.match(rule,/top:var\(--app-header-height,76px\)/);
 }
 assert.match(app,/headerObserver\.observe\(appHeader\)/);
 assert.match(app,/appHeader\.getBoundingClientRect\(\)\.height/);
 assert.match(css,/\.wsList\.wsVirtual\{[^}]*overflow:visible/);
 assert.match(css,/\.wsComposer\{[^}]*position:sticky;bottom:0/);
});
