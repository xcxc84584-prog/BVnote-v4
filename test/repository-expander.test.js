import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("Explorer expander remains available for empty child scopes",()=>{
 const ui=read("repository-ui.js");
 assert.match(ui,/n\.expand\.hidden=!!mode;/);
 assert.match(ui,/branches\.delete\(key\);record\("ui","repository_expand"\)/);
 assert.match(ui,/n\.expand\.setAttribute\("aria-expanded"/);
 assert.match(ui,/n\.expand\.setAttribute\("aria-busy"/);
});
test("Explorer expander has an independent nonshrinking touch target",()=>{
 const css=read("style.css");
 assert.match(css,/\.repoCard\{width:auto;flex:1 1 0;min-width:0\}/);
 assert.match(css,/\.repoExpand:not\(\[hidden\]\)\{display:grid;place-items:center;flex:0 0 var\(--repo-expand-size,44px\)/);
});
test("v0.0.44 entry point and runtime version agree",()=>{
 assert.equal(JSON.parse(read("package.json")).version,"0.0.44");
 assert.match(read("linkcore.js"),/version:"0\.0\.44"/);
 assert.match(read("index.html"),/app\.js\?v=0044/);
 assert.match(read("index.html"),/style\.css\?v=0044/);
});
