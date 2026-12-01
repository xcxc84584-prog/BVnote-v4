import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("compact login keeps language in settings and retains shared attention",()=>{const html=read("index.html"),app=read("app.js"),css=read("style.css");assert.doesNotMatch(html,/id="loginLanguage"/);assert.match(html,/id="language"/);assert.match(app,/\["settings","language"\].*attention.seen/);assert.match(app,/dismissAttention\("language"\)/);assert.match(css,/body\[data-page="login"\] header \.brand\{display:none\}/);assert.match(css,/:is\(#repoAdd,#settings,#language\)\.attention/);});
