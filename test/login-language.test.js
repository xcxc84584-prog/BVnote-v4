import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("login header exposes localized language shortcut independent of compatibility card",()=>{const html=read("index.html"),app=read("app.js"),css=read("style.css");assert.match(html,/<button id="loginLanguage"[^>]*data-label="language"[^>]*aria-controls="languageDialog"/);assert.match(app,/\$\("loginLanguage"\)\.hidden=!login/);assert.match(app,/id==="loginLanguage"\?"language":id/);assert.match(app,/\$\("loginLanguage"\)\.onclick=.*dismissAttention\("language"\).*\$\("languageDialog"\)\.showModal\(\)/);assert.match(css,/:is\(#repoAdd,#settings,#language,#loginLanguage\)\.attention/);});
