import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,rm,symlink} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {CORE} from "../linkcore.js";
import {createLocalAgentAPI} from "../local-agent-api.js";
import {nodeLocalAdapter,dispatchMcp,askLocal,serveLocal} from "../tools/local-agent.mjs";
const owner="test-owner",id="repo_11111111-1111-4111-8111-111111111111",entry="22222222-2222-4222-8222-222222222222",file="33333333-3333-4333-8333-333333333333";
async function fixture(t){
 const root=await mkdtemp(path.join(os.tmpdir(),"cn-agent-"));t.after(()=>rm(root,{recursive:true,force:true}));
 const put=(p,v)=>writeFile(path.join(root,...p),JSON.stringify(v));const repo=path.join(root,"repositories",id);
 await mkdir(path.join(repo,"entries"),{recursive:true});await mkdir(path.join(repo,"files"));
 await put([".cluster-note.json"],{owner,schema:1});
 await put(["repositories",id,"repository.json"],{id,owner,schema:1,name:"Test"});
 await put(["repositories",id,"entries",entry+".json"],{id:entry,schema:1,kind:"text",text:"Private note"});
 await put(["repositories",id,"entries",file+".json"],{id:file,schema:1,kind:"file",name:"example.txt",mime:"text/plain",size:6});
 await writeFile(path.join(repo,"files",file),"abcdef");
 const adapter=await nodeLocalAdapter(root),logs=[];
 return {root,repo,adapter,api:createLocalAgentAPI({adapter,owner,record:(...x)=>logs.push(x)}),logs};
}
test("local API lists metadata and reads only scoped text and bounded attachment ranges",async t=>{
 const {api,logs}=await fixture(t);
 assert.equal((await api.call("list_repositories",{path:""})).items[0].id,id);
 const list=await api.call("list_entries",{path:id});assert.equal(list.items.length,2);assert.ok(list.items.every(x=>!("text" in x)));
 assert.equal((await api.call("read_entry",{path:id,id:entry})).text,"Private note");assert.equal((await api.call("search_entries",{path:id,query:"private"})).items[0].id,entry);
 assert.deepEqual(await api.call("read_attachment",{path:id,id:file,offset:2,length:2,encoding:"utf8"}),{id:file,offset:2,size:6,next:4,encoding:"utf8",data:"cd"});
 assert.ok(!JSON.stringify(logs).includes("Private note"));
 await assert.rejects(api.call("read_attachment",{path:id,id:file,length:CORE.agentAPI.ai.readBytes+1}),/invalid_range/);
});
test("rejects traversal, non-read tools, foreign owners and symlinks",async t=>{
 const {api,adapter,repo}=await fixture(t);
 await assert.rejects(api.call("list_entries",{path:"../"}),/invalid_path/);
 await assert.rejects(api.call("write",{path:id}),/invalid_operation/);
 await assert.rejects(createLocalAgentAPI({adapter,owner:"foreign"}).call("list_repositories",{path:""}),/owner_mismatch/);
 if(process.platform!=="win32"){await rm(path.join(repo,"files",file));await symlink("/etc/passwd",path.join(repo,"files",file));await assert.rejects(api.call("read_attachment",{path:id,id:file}),/symlink_denied/)}
});
test("MCP advertises read-only tools, returns results and handles invalid methods",async t=>{
 const {api}=await fixture(t);const msg=(method,params={})=>({jsonrpc:"2.0",id:1,method,params});
 const init=await dispatchMcp(api,msg("initialize",{protocolVersion:"2025-03-26"}));assert.equal(init.result.protocolVersion,"2025-03-26");
 const list=await dispatchMcp(api,msg("tools/list"));assert.equal(list.result.tools.length,15);assert.ok(list.result.tools.filter(x=>!["invoke","invoke_batch"].includes(x.name)).every(x=>x.annotations.readOnlyHint));assert.ok(list.result.tools.some(x=>x.name==="manual"));const denied=await dispatchMcp(api,msg("tools/call",{name:"invoke",arguments:{command:'create<attachment>(name:"forbidden.txt",content:"x")'}}));assert.equal(denied.result.isError,true);
 const r=await dispatchMcp(api,msg("tools/call",{name:"read_entry",arguments:{path:id,id:entry}}));assert.equal(JSON.parse(r.result.content[0].text).text,"Private note");
 assert.equal((await dispatchMcp(api,msg("write"))).error.code,-32601);
 assert.equal(await dispatchMcp(api,{jsonrpc:"2.0",method:"notifications/initialized"}),null);
});
test("GPT-6 CLI handles function calls using selected model and no persistent response storage",async t=>{
 const {api}=await fixture(t);let n=0;
 const answer=await askLocal(api,"Read my note",{key:"test-key",fetcher:async(url,opts)=>{const b=JSON.parse(opts.body);assert.equal(url,CORE.agentAPI.ai.responsesUrl);assert.equal(b.model,CORE.agentAPI.ai.model);assert.equal(b.store,false);if(n++===0)return Response.json({output:[{type:"function_call",name:"read_entry",call_id:"c1",arguments:JSON.stringify({path:id,id:entry})}]});assert.ok(b.input.some(x=>x.type==="function_call_output"&&JSON.parse(x.output).text==="Private note"));return Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text:"Summary"}]}]})}});
 assert.equal(answer,"Summary");
});
test("loopback API requires separate local bearer and rejects browser origins",async t=>{
 const {api}=await fixture(t),token="x".repeat(40),server=serveLocal(api,{token});t.after(()=>new Promise(resolve=>server.close(resolve)));await new Promise((resolve,reject)=>{server.once("listening",resolve);server.once("error",reject)});
 const url="http://127.0.0.1:"+server.address().port+"/v1/read",body=JSON.stringify({operation:"list_repositories",arguments:{path:""}});
 assert.equal((await fetch(url,{method:"POST",body})).status,403);
 assert.equal((await fetch(url,{method:"POST",headers:{Authorization:"Bearer "+token,Origin:"https://example.org"},body})).status,403);
 const r=await fetch(url,{method:"POST",headers:{Authorization:"Bearer "+token},body});assert.equal(r.status,200);assert.equal((await r.json()).items[0].id,id);
 const mcp="http://127.0.0.1:"+server.address().port+"/mcp",headers={Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json, text/event-stream"};
 const init=await fetch(mcp,{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",id:1,method:"initialize",params:{protocolVersion:CORE.agentAPI.ai.protocol}})});assert.equal(init.status,200);assert.equal((await init.json()).result.protocolVersion,CORE.agentAPI.ai.protocol);
 const tools=await fetch(mcp,{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",id:2,method:"tools/list"})});assert.ok((await tools.json()).result.tools.some(x=>x.name==="search_entries"));
 const note=await fetch(mcp,{method:"POST",headers,body:JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized"})});assert.equal(note.status,202);
});

test("opt-in local file CRUD marks the browser index dirty and never writes outside the authorized repo",async t=>{const {root,repo}=await fixture(t);const adapter=await nodeLocalAdapter(root,{write:true,destructive:true}),api=createLocalAgentAPI({adapter,owner,write:true,destructive:true});const made=await api.call("create_attachment",{path:id,name:"answer.docx",content:"中文"}),newId=made.items[0].id;assert.equal((await api.call("read_document",{path:id,id:newId,member:"word/document.xml"})).text.includes("中文"),true);await api.call("rename_attachment",{path:id,id:newId,name:"notes.docx"});assert.equal((await api.call("read_entry",{path:id,id:newId})).name,"notes.docx");const replacement=await api.call("replace_attachment",{path:id,id:newId,name:"new.txt",content:"new"});await assert.rejects(api.call("read_entry",{path:id,id:newId}));await api.call("delete_attachment",{path:id,id:replacement.items[0].id});await assert.rejects(api.call("read_entry",{path:id,id:replacement.items[0].id}));assert.equal((await adapter.read(["repositories",id,CORE.workspace.indexDirty],0,1)).bytes[0],49);const readOnly=createLocalAgentAPI({adapter,owner});await assert.rejects(readOnly.call("create_attachment",{path:id,name:"bad.txt",content:"x"}),/invalid_operation/);await assert.rejects(api.call("create_attachment",{path:"../",name:"bad.txt",content:"x"}),/invalid_path/)});


test("local read endpoint accepts declared read tools and denies write tools even with valid credentials",async t=>{
 const {root}=await fixture(t),adapter=await nodeLocalAdapter(root,{write:true,destructive:true}),api=createLocalAgentAPI({adapter,owner,write:true,destructive:true}),token="r".repeat(40),server=serveLocal(api,{token});
 t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve))});await new Promise((resolve,reject)=>{server.once("listening",resolve);server.once("error",reject)});
 const url="http://127.0.0.1:"+server.address().port+"/v1/read",headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
 const call=(operation,args)=>fetch(url,{method:"POST",headers,body:JSON.stringify({operation,arguments:args})});
 assert.equal(api.tools.find(x=>x.name==="read_document").annotations.readOnlyHint,true);
 assert.equal(api.tools.find(x=>x.name==="create_attachment").annotations.readOnlyHint,false);
 assert.equal((await call("list_repositories",{path:""})).status,200);
 assert.equal((await call("create_attachment",{path:id,name:"blocked.txt",content:"blocked"})).status,403);
 assert.equal((await call("delete_attachment",{path:id,id:entry})).status,403);
 assert.equal((await call("unknown",{})).status,403);
});
test("local MCP resolves a moved repository by logical ancestry, not its old path",async t=>{
 const {root,api}=await fixture(t),destination="repo_44444444-4444-4444-8444-444444444444";
 const container=path.join(root,"repositories",destination);await mkdir(container);
 await writeFile(path.join(container,"repository.json"),JSON.stringify({owner,id:destination,schema:1,name:"Destination"}));
 const index={schema:1,owner,revision:1,entries:[{id:destination,parentId:null,storagePath:[destination],revision:0},{id,parentId:destination,storagePath:[id],revision:1}]};
 await writeFile(path.join(root,".cluster-note-placement-head.json"),JSON.stringify({format:"snapshot",index}));
 assert.deepEqual((await api.call("list_repositories",{path:""})).items.map(r=>r.id),[destination]);
 assert.equal((await api.call("list_repositories",{path:destination})).items[0].path,destination+"/"+id);
 assert.equal((await api.call("read_entry",{path:destination+"/"+id,id:entry})).text,"Private note");
 await assert.rejects(api.call("read_entry",{path:id,id:entry}),/invalid_path/);
});
