import {test} from "node:test";
import assert from "node:assert/strict";
import {CORE} from "../linkcore.js";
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
 assert.match(css,/\.repoExpand:not\(\[hidden\]\)\{display:grid;place-items:center;flex:0 0 var\(--repo-expand-size\)/);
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
 assert.match(css,/\.repoExpand svg\{display:block;width:var\(--repo-chevron-size\);height:var\(--repo-chevron-size\)/);
 assert.match(css,/min-height:var\(--repo-expand-size\);padding:0;border:0;border-radius:var\(--repo-button-radius\);background:transparent/);
});

test("Idle prefetch is bounded, cancelable and promoted by user demand",()=>{
 const ui=read("repository-ui.js");
 assert.match(ui,/requestIdleCallback\(run,\{timeout:cfg\.explorer\.idleTimeoutMs\}\)/);
 assert.match(ui,/cancelIdleCallback\(prefetchIdle\)/);
 assert.match(ui,/speculative>=prefetchLimit\(effectiveRenderLevel\(performanceController.config.level\),cfg.explorer.prefetchMaxBranches\)/);
 assert.match(ui,/cached.prefetch=false/);
 assert.match(ui,/prefetchFailures.add\(key\)/);
 assert.equal(CORE.repositories.explorer.prefetchMaxBranches,8);
});

test("Refresh closes every expanded branch and invalidates outstanding loads",()=>{const ui=read("repository-ui.js"),html=read("index.html"),app=read("app.js");assert.match(html,/id="repoMenuRefresh"/);assert.match(app,/repoUI\?\.refresh\(\)/);assert.match(ui,/expanded.clear\(\);flushExpanded\(\);resetBranches\(\)/);assert.match(ui,/explorerEpoch\+\+;branches.clear\(\)/);assert.match(ui,/if\(!expanded.size\)return rows/);assert.match(ui,/const fresh=await listRepositories\(root,user.sub,false\)/);});

test("Refresh menu state resynchronizes after initialization and on opening",()=>{const app=read("app.js"),ui=read("repository-ui.js");assert.match(app,/finally\{busy=false;repoUI\?\.syncMenuState\(\)/);assert.match(app,/repoUI\?\.syncMenuState\(\);menu\(false\)/);assert.match(ui,/function syncMenuState\(\)\{const unavailable=workspace\.mirrorPushActive\|\|!loaded\|\|navBusy\(\)\|\|!!mode\|\|document.body.dataset.page!=="home";\$\("repoMenuRefresh"\).disabled=unavailable\|\|table.busy;/);assert.match(ui,/refresh,toggleDirectory,async invalidateTableDirectory/);assert.match(ui,/toggle.disabled=unavailable\|\|table.busy/);assert.match(ui,/syncAgentState\(\);\}/);});

test("Explorer prefetch survives repeated renders and starts without artificial delay",()=>{const ui=read("repository-ui.js");assert.equal(CORE.repositories.explorer.prefetchDelayMs,0);assert.match(ui,/if\(prefetchTimer\|\|prefetchIdle\|\|prefetchActive\)return/);assert.match(ui,/requestIdleCallback\(run,\{timeout:cfg\.explorer\.idleTimeoutMs\}\)/);assert.match(ui,/n.expanderSignature===signature/);assert.match(ui,/const iconTemplates=new Map/);});

test("persistent snapshots are verified before rendering and not used for navigation while provisional",()=>{const ui=read("repository-ui.js");assert.match(ui,/boundedIndexRead\(readBranchIndex\(disk,repositoryStorageIdentity\(disk,user.sub\),key\)\)/);assert.match(ui,/state.provisional=true/);assert.match(ui,/cached.rows.length&&!cached.provisional/);assert.match(ui,/await refreshBranchIndex\(user.sub,root\)/)});

test("Explorer visual defaults use CORE and palette tokens",()=>{const ui=read("repository-ui.js"),css=read("style.css");for(const v of ["row-height","expand-size","chevron-size","branch-arm","button-radius","button-gap","focus-inset","busy-radius","busy-opacity","busy-animation","line-size"]){assert.ok(ui.includes('"--repo-'+v+'"'),v);assert.ok(css.includes('var(--repo-'+v+')'),v)}assert.equal(CORE.repositories.explorer.buttonPx,44);assert.equal(CORE.repositories.explorer.chevronPx,14);assert.match(css,/border-top-color:var\(--text\)/);assert.match(css,/prefers-reduced-motion:reduce/);assert.match(ui,/t\(open\?"repoCollapseChildren":"repoExpandChildren"\)/)});
