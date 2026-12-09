import test from "node:test";
import assert from "node:assert/strict";
import {validNeonOperation,handleNeonStorage} from "./neon-storage.js";
import {checkNeonGrant,neonGrantControl} from "./neon-agent-grants.js";
import {permittedTools} from "./plugin-tool-schema.js";
const id="4ef98990-0069-42aa-96e1-f6140fc83ef0";
const url="https://example.test/user/repository/v1/neon";
const req=(op,b)=>new Request(url+"/"+op,{method:"POST",body:JSON.stringify(b)});
test("Neon operations validate version, IDs and deletion confirmation",()=>{
 assert.equal(validNeonOperation("write",{id,version:id,content:"YQ=="}),true);
 assert.equal(validNeonOperation("write",{id,content:"YQ=="}),false);
 assert.equal(validNeonOperation("trash",{id,confirm:false}),false);
 assert.equal(validNeonOperation("trash",{id,confirm:true,recursive:true}),true);
 assert.equal(validNeonOperation("create",{name:"../escape",parentId:id,content:""}),false);
 assert.equal(validNeonOperation("upload_chunk",{session:id,offset:-1,content:"YQ=="}),false);
});
test("Neon membership and caller identity are enforced before storage operations",async()=>{
 let calls=0;
 const sql=async(parts,...args)=>{const q=parts.join("?");if(q.includes("SELECT member_since"))return [{member_since:null,blacklisted_at:null}];if(q.includes("INSERT INTO cn_logs"))return [];calls++;throw Error("unexpected");};
 const res=await handleNeonStorage(req("status",{owner:"another"}),sql,{role:"user",sub:"member-a"});
 assert.equal(res.status,403);assert.equal((await res.json()).error,"member_required");assert.equal(calls,0);
});
test("signed Neon grants cannot use PowerShell or Drive scopes",async()=>{
 const claims={role:"agent_storage",provider:"neon",sub:"a",jti:id,folder:id,scope:"root",permissions:["read"],allowall:false};
 const tools=permittedTools(claims);assert.ok(tools.some(t=>t.name==="list"));assert.ok(!tools.some(t=>t.name==="ps_execute"||t.name==="write"));
 assert.equal(await checkNeonGrant(async()=>{throw Error("no query expected")},{...claims,scope:"repo_"+id}),false);
 const r=await neonGrantControl(req("grant",{action:"grant",permissions:["read"]}),async()=>{throw Error("no query expected")},{sub:"a",role:"user"},()=>{throw Error("no sign expected")});
 assert.equal(r.status,409);
});
