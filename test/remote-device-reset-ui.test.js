import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";import {CORE} from "../linkcore.js";import {remoteResetWords} from "../remote-agent-ui.js";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("remote reset uses six locales, shared modal and clears all panel-local authorization state",()=>{
 for(const lang of CORE.languages){assert.equal(remoteResetWords[lang].length,5);assert.ok(remoteResetWords[lang].every(s=>typeof s==="string"&&s.length>0))}
 const ui=read("remote-agent-ui.js"),local=read("local-ps-ui.js"),modal=read("agent-confirm-ui.js");
 assert.ok(ui.includes("titleGroup.append(el(\"strong\",tr(0)),resetButton)"));assert.ok(ui.includes("await confirm(rw(1))"));assert.ok(ui.includes("{action:A.reset,confirm:true}"));assert.ok(ui.includes("rows=[];taskState.clear();commandState.clear();expanded.clear();duration=String(C.defaultGrantMinutes);permanent=false"));
 assert.ok(ui.includes("await notify(rw("));assert.ok(local.includes("notify:message=>confirmation.notify(message)"));assert.ok(modal.includes("d.showModal()"));assert.ok(modal.includes("if(!inform)"));
 assert.ok(read("style.css").includes("color:var(--text);font-size:.75rem;text-decoration:underline"));
});
