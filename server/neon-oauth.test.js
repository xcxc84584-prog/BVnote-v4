import test from "node:test";
import assert from "node:assert/strict";
import {CORE} from "../linkcore.js";
import {pluginOAuth} from "./plugin-oauth.js";
import {checkNeonGrant} from "./neon-agent-grants.js";
import {permittedTools} from "./plugin-tool-schema.js";
const O=CORE.agentAPI.pluginMCP.oauth,id="4ef98990-0069-42aa-96e1-f6140fc83ef0",root="4ef98990-0069-42aa-96e1-f6140fc83ef1",client="A".repeat(43),code="B".repeat(43),challenge="C".repeat(43),verify="D".repeat(43);
const owner="member-a",base={client_id:client,redirect_uri:O.callback,response_type:"code",code_challenge_method:"S256",code_challenge:challenge,state:"state",approve:true,provider:"neon",permissions:["read","write","execute"]};
const request=(path,body,form=false)=>new Request("https://example.test"+path,{method:"POST",body:form?new URLSearchParams(body):JSON.stringify(body)});
test("OAuth consent binds Neon explicitly and does not fall back to Drive on membership denial",async()=>{
 let calls=[];const sql=async(parts,...args)=>{const q=parts.join("?");calls.push(q);if(q.includes("SELECT id FROM cn_plugin_oauth_clients"))return [{id:client}];if(q.includes("WITH entitled AS"))return [];throw Error("unexpected")};
 const r=await pluginOAuth(request(O.consent,base),{},sql,{user:{sub:owner},sign:()=>{throw Error("no sign")}});
 assert.equal(r.status,403);assert.equal((await r.json()).error,"member_required");assert.ok(!calls.some(q=>q.includes("cn_drive_bindings")));
});
test("OAuth consent records selected provider, PKCE and exact permissions",async()=>{
 let inserted;const sql=async(parts,...args)=>{const q=parts.join("?");if(q.includes("SELECT id FROM cn_plugin_oauth_clients"))return [{id:client}];if(q.includes("WITH entitled AS"))return [{folder_id:root}];if(q.includes("INSERT INTO cn_plugin_oauth_codes")){inserted={q,args};return []}throw Error("unexpected")};
 const r=await pluginOAuth(request(O.consent,base),{},sql,{user:{sub:owner}});assert.equal(r.status,200);assert.ok(inserted.q.includes("permissions,provider"));assert.equal(inserted.args.at(-1),"neon");assert.ok(inserted.args.includes(JSON.stringify(base.permissions)));const next=new URL((await r.json()).redirect);assert.equal(next.searchParams.get("state"),base.state);assert.ok(next.searchParams.get("code"));
});
test("Neon code exchange and refresh sign provider-bound OAuth tokens",async()=>{
 for(const grant_type of ["authorization_code","refresh_token"]){let payload;const sql=async(parts)=>{const q=parts.join("?");assert.ok(q.includes("cn_neon_agent_grants"));return [{id,owner,folder_id:root,expires_at:null,permissions:["read","write"],provider:"neon"}]};
 const b=grant_type==="authorization_code"?{grant_type,client_id:client,redirect_uri:O.callback,code,code_verifier:verify}:{grant_type,client_id:client,refresh_token:code};
 const r=await pluginOAuth(request(O.token,b,true),{},sql,{sign:async(c)=>{payload=c;return "signed-test"}});assert.equal(r.status,200);assert.equal((await r.json()).access_token,"signed-test");assert.equal(payload.provider,"neon");assert.equal(payload.role,"plugin_mcp");assert.equal(payload.folder,root);assert.equal(payload.sub,owner);
 }
});
test("Neon OAuth read-only tokens cannot execute; execute requires explicit write and chat scope",async()=>{
 const claims={role:"plugin_mcp",provider:"neon",sub:owner,folder:root,jti:id,scope:"root",allowall:false,permissions:["read"]};
 assert.ok(!permittedTools(claims).some(t=>t.name==="ps_execute"));
 assert.ok(!permittedTools({...claims,permissions:["read","execute"]}).some(t=>t.name==="ps_execute"));
 const p=permittedTools({...claims,permissions:["read","write","execute"]}).find(t=>t.name==="ps_execute");assert.ok(p.inputSchema.required.includes("chatId"));assert.ok(p.inputSchema.required.includes("confirm"));
 assert.equal(await checkNeonGrant(async(parts)=>{assert.ok(parts.join("?").includes("member_since IS NOT NULL"));return []},claims),false);
});
