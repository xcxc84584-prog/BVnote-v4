import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CORE} from "../linkcore.js";
import {words} from "../agent-workspace/i18n.js";
import {setTextLineTotal} from "../document-viewer-core.js";
test("shared toolbar sizing and full localized line count are preserved",()=>{assert.equal(CORE.textViewer.toolbar.heightPx,44);assert.equal(CORE.textViewer.toolbar.minWidthPx,44);const output={};setTextLineTotal(output,"共 123456789 行");assert.equal(output.title,output.textContent);const css=readFileSync(new URL("../style.css",import.meta.url),"utf8");assert.match(css,/\.mdViewer \.mdFoot\{[^}]*flex-wrap:nowrap/);assert.match(css,/\.mdViewer \.mdFoot \.mdLineForm input,\.mdViewer \.mdFoot \.mdLineForm button,\.mdViewer \.mdFoot \.fileEditorAction\{/);});
test("programming workspace title is localized and entry key remains unchanged",()=>{const locales=["zh-TW","en","fr","ja","es","hi"],titles=["編程工作區","Programming Workspace","Espace de programmation","プログラミングワークスペース","Espacio de programación","प्रोग्रामिंग कार्यस्थल"];const lang=readFileSync(new URL("../language.js",import.meta.url),"utf8").split("\n").find(l=>l.startsWith("const agentMenuKeys="));assert.ok(lang.includes('"agentMenuWorkspace"'));for(let i=0;i<locales.length;i++){assert.equal(words(locales[i]).title,titles[i]);assert.ok(lang.includes('"'+titles[i]+'"'));}});
