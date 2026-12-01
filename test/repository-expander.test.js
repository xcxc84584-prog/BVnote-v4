import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("Explorer expander remains available for empty child scopes",()=>{
 const ui=read("repository-ui.js");
 assert.match(ui,/n\.expand\.hidden=!!mode;/);
 assert.match(ui,/if\(cached\?\.failed\)branches\.delete\(key\)/);
 assert.match(ui,/"aria-expanded":String\(open\)/);
 assert.match(ui,/"aria-busy":String\(busy\)/);
});
test("Explorer expander has an independent nonshrinking touch target",()=>{
 const css=read("style.css");
 assert.match(css,/\.repoCard\{width:auto;flex:1 1 0;min-width:0\}/);
 assert.match(css,/\.repoExpand:not\(\[hidden\]\)\{display:grid;place-items:center;flex:0 0 var\(--repo-expand-size,44px\)/);
});
test("entry point and runtime version agree",()=>{const version=JSON.parse(read("package.json")).version,tag=version.replaceAll(".","");assert.ok(read("linkcore.js").includes(`version:"${version}"`));for(const name of ["app.js","style.css"])assert.ok(read("index.html").includes(`${name}?v=${tag}`))});

test("Explorer uses cached branches and frame-batched rendering",()=>{
 const ui=read("repository-ui.js");
 assert.match(ui,/else if\(!branch\)void fetchBranch\(r\)/);
 assert.match(ui,/if\(branches.has\(key\)\)return/);
 assert.match(ui,/filterKey=null;queueFilter\(\)\}/);
 assert.match(ui,/mode\|\|visible===rows\?null:flatView\(visible\)/);
 assert.match(ui,/setTimeout\(flushExpanded,cfg.explorer.persistDelayMs\)/);
});
test("Compact chevron retains 44px touch area",()=>{
 const css=read("style.css");
 assert.match(css,/\.repoExpand svg\{display:block;width:14px;height:14px/);
 assert.match(css,/min-height:44px;padding:0;border:0;border-radius:8px;background:transparent/);
});

test("Idle prefetch is bounded, cancelable and promoted by user demand",()=>{
 const ui=read("repository-ui.js"), core=read("linkcore.js");
 assert.match(ui,/requestIdleCallback\(run,\{timeout:cfg\.explorer\.idleTimeoutMs\}\)/);
 assert.match(ui,/cancelIdleCallback\(prefetchIdle\)/);
 assert.match(ui,/speculative>=cfg.explorer.prefetchMaxBranches/);
 assert.match(ui,/cached.prefetch=false/);
 assert.match(ui,/prefetchFailures.add\(key\)/);
 assert.match(core,/prefetchMaxBranches:8/);
});

test("Refresh closes every expanded branch and invalidates outstanding loads",()=>{const ui=read("repository-ui.js"),html=read("index.html"),app=read("app.js");assert.match(html,/id="repoMenuRefresh"/);assert.match(app,/repoUI\?\.refresh\(\)/);assert.match(ui,/expanded.clear\(\);flushExpanded\(\);resetBranches\(\)/);assert.match(ui,/explorerEpoch\+\+;branches.clear\(\)/);assert.match(ui,/if\(!expanded.size\)return rows/);assert.match(ui,/const fresh=await listRepositories\(root,user.sub,false\)/);});

test("Refresh menu state resynchronizes after initialization and on opening",()=>{const app=read("app.js"),ui=read("repository-ui.js");assert.match(app,/finally\{busy=false;repoUI\?\.syncMenuState\(\)/);assert.match(app,/repoUI\?\.syncMenuState\(\);menu\(false\)/);assert.match(ui,/function syncMenuState\(\)\{\$\("repoMenuRefresh"\).disabled=!loaded\|\|navBusy\(\)/);assert.match(ui,/refresh,syncMenuState,clear/);});

test("Explorer prefetch survives repeated renders and starts without artificial delay",()=>{const ui=read("repository-ui.js"),core=read("linkcore.js");assert.match(core,/prefetchDelayMs:0/);assert.match(ui,/if\(prefetchTimer\|\|prefetchIdle\|\|prefetchActive\)return/);assert.match(ui,/requestIdleCallback\(run,\{timeout:cfg\.explorer\.idleTimeoutMs\}\)/);assert.match(ui,/n.expanderSignature===signature/);assert.match(ui,/const iconTemplates=new Map/);});

test("persistent snapshots are verified before rendering and not used for navigation while provisional",()=>{const ui=read("repository-ui.js");assert.match(ui,/boundedIndexRead\(readBranchIndex\(disk,user.sub,key\)\)/);assert.match(ui,/state.provisional=true/);assert.match(ui,/cached.rows.length&&!cached.provisional/);assert.match(ui,/await refreshBranchIndex\(user.sub\)/)});
