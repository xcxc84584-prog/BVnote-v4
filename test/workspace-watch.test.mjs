import test from "node:test";
import assert from "node:assert/strict";
import {appendWorkspaceChange,workspaceChangesSince} from "../tools/ps-pair-agent.mjs";
import {CORE} from "../linkcore.js";
const root=()=>({revision:0,changes:[]});
test("file watch preserves monotonic cursor and coalesces case-insensitive duplicate paths",()=>{
 const r=root();
 appendWorkspaceChange(r,"rename","src/main.cpp",8);
 appendWorkspaceChange(r,"change","SRC\\main.cpp",8);
 appendWorkspaceChange(r,"change","src\\other.cpp",8);
 assert.equal(r.revision,3);
 const result=workspaceChangesSince(r,0);
 assert.equal(result.full,false);
 assert.equal(result.changes.length,2);
 assert.equal(result.changes[0].kind,"rename");
 assert.equal(result.changes[0].revision,2);
 assert.equal(workspaceChangesSince(r,2).changes[0].relative,"src\\other.cpp");
 assert.deepEqual(workspaceChangesSince(r,3),{full:false,changes:[]});
});
test("watch history gap, missing filename, invalid relative path, and ahead cursor force reconciliation",()=>{
 const r=root();
 for(let i=0;i<4;i++)appendWorkspaceChange(r,"change","file"+i,2);
 assert.equal(r.changes.length,2);
 assert.equal(workspaceChangesSince(r,0).full,true);
 assert.equal(workspaceChangesSince(r,2).full,false);
 assert.equal(workspaceChangesSince(r,5).full,true);
 for(const name of [null,"..\\private","C:\\outside","/outside","file:stream"]){
  const cursor=r.revision;appendWorkspaceChange(r,"rename",name,2);
  assert.equal(workspaceChangesSince(r,cursor).full,true);
 }
});
test("event wait is bounded within control transport deadline",()=>{
 const c=CORE.agentAPI.workspaceUI.watchSync;
 assert.ok(c.waitMs+c.debounceMs<CORE.agentAPI.permissionPolicy.timeoutMs);
 assert.ok(c.historyMax>=CORE.agentAPI.workspaceUI.rootMax);
 assert.ok(c.reconcileMs>c.waitMs);
 assert.equal(CORE.agentAPI.workspaceUI.methods["root.changes"],"root.changes");
});
