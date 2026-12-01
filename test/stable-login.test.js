import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CORE} from "../linkcore.js";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("login boot uses shared dimensions before revealing initialized UI",()=>{const html=read("index.html"),app=read("app.js"),boot=read("login-bootstrap.js"),css=read("style.css");assert.match(html,/<html[^>]*data-boot="pending"/);assert.match(html,/<body data-page="login">/);assert.match(boot,/applyPalette\(\)/);assert.match(boot,/a\.compatLogoPx/);assert.equal(CORE.auth.compatLogoPx,80);assert.ok(app.indexOf("try{initPalette()}")<app.indexOf("paintCompatibility();revealLogin()"));assert.match(css,/html\[data-boot="pending"\] body\[data-page="login"\]\{visibility:hidden\}/);assert.match(css,/#login \.logo\{width:var\(--login-logo\);height:var\(--login-logo\)/);});
test("browser choices share one row and login reserves a fixed action slot",()=>{const html=read("index.html"),css=read("style.css");assert.match(html,/<div class="browserChoices"><button id="browserChrome"[\s\S]*?id="browserExternal"[\s\S]*?id="browserCopy"[\s\S]*?<\/button><\/div>/);assert.match(css,/\.browserChoices\{display:flex/);assert.match(css,/\.browserChoices button\{display:flex;flex:1 1 0;min-width:0/);assert.match(css,/\.loginActions\{width:100%;height:var\(--login-action-min\)/);});
