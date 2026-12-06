import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {createWorkspaceTerminals,loadNativePty} from "../tools/workspace-terminal.mjs";
test("Windows ConPTY: real persistent PowerShell process, resize, output and exit",{skip:process.platform!=="win32",timeout:60000},async()=>{
 const pty=await loadNativePty();assert.ok(pty,"node-pty native package must load in Windows CI");
 const actor={},root={path:process.cwd()},ps=path.join(process.env.SystemRoot,"System32","WindowsPowerShell","v1.0","powershell.exe"),m=createWorkspaceTerminals({pty,ps,authorized:a=>a===actor});
 try{
 const {sessionId}=await m.call("terminal.create",{rootId:"native",cols:100,rows:30},actor,root),args={rootId:"native",sessionId};let offset=0,output="";
 async function until(predicate){const deadline=Date.now()+20000;while(Date.now()<deadline){const r=await m.call("terminal.output",{...args,offset},actor,root);offset=r.next;output+=r.data;if(predicate(r))return r;await delay(100)}throw Error("Native terminal did not produce expected output")}
 // Do not assume a localized or styled prompt is plain text. Wait for the first output.
 await until(()=>output.length>0);
 await m.call("terminal.input",{...args,data:"$clusterValue = 42\r"},actor,root);
 await m.call("terminal.input",{...args,data:"Write-Output ('cluster-' + $clusterValue)\r"},actor,root);
 await until(()=>/cluster-42/.test(output.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,"")));
 await m.call("terminal.resize",{...args,cols:90,rows:25},actor,root);
 await m.call("terminal.input",{...args,data:"exit\r"},actor,root);const end=await until(r=>!r.running);assert.equal(end.exitCode,0);await m.call("terminal.close",args,actor,root)
 }finally{await m.close()}
});
