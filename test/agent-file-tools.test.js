import test from "node:test";
import assert from "node:assert/strict";
import {createChatAgentAPI,toolsForChat} from "../chat-agent-tools.js";
import {createMcpChannel} from "../agent-channel.js";
import {makeZip} from "../agent-artifacts.js";
import {readAgentPdf} from "../agent-pdf-read.js";
import {CORE} from "../linkcore.js";
import {readFileSync} from "node:fs";
const source={id:"old",kind:"file",name:"old.cpp",mime:"text/x-c++",size:3,createdAt:"2026-12-03"};
test("read-only tools omit mutation schemas and direct writes are denied",async()=>{
 const api=createChatAgentAPI({rows:[source],mutate:()=>{throw Error("must not write")}});
 await assert.rejects(api.call("create_attachment",{name:"a.cpp",content:"x"}),/file_permission_denied/);
 const list=await createMcpChannel(api,toolsForChat(false)).dispatch({jsonrpc:"2.0",id:1,method:"tools/list"});
 assert.equal(list.result.tools.length,14);assert.ok(list.result.tools.filter(x=>!["invoke","invoke_batch"].includes(x.name)).every(x=>x.annotations.readOnlyHint));const denied=await createMcpChannel(api,toolsForChat(false)).dispatch({jsonrpc:"2.0",id:2,method:"tools/call",params:{name:"invoke",arguments:{command:'create<attachment>(name:"a.cpp",content:"x")'}}});assert.equal(denied.result.isError,true);
 const all=await createMcpChannel(api,toolsForChat(true)).dispatch({jsonrpc:"2.0",id:1,method:"tools/list"});
 assert.equal(all.result.tools.length,18);assert.equal(all.result.tools.find(x=>x.name==="delete_attachment").annotations.destructiveHint,true);
 assert.equal(all.result.tools.find(x=>x.name==="create_attachment").annotations.readOnlyHint,false);
});
test("authorized files are saved through the scoped adapter and become readable in the same turn",async()=>{
 const files=new Map([["old",new Blob(["old"])]]);let canWrite=true,n=0;
 const api=createChatAgentAPI({rows:[source],canWrite:()=>canWrite,readAttachment:r=>files.get(r.id),mutate:async({operation,target,artifact,name})=>{
  if(operation==="delete_attachment"){files.delete(target.id);return {removed:[target.id]}}
  if(operation==="rename_attachment")return {rows:[{...target,name}]};
  const row={id:"new"+(++n),kind:"file",name:artifact.name,mime:artifact.blob.type,size:artifact.blob.size,createdAt:"2026-12-03"};files.set(row.id,artifact.blob);
  if(operation==="replace_attachment"){files.delete(target.id);return {rows:[row],removed:[target.id]}}return {rows:[row]};
 }});
 const created=await api.call("create_attachment",{name:"main.cpp",content:"int main(){}"});const id=created.items[0].id;
 assert.equal((await api.call("read_attachment",{id})).text,"int main(){}");
 await api.call("rename_attachment",{id,name:"app.cpp"});assert.equal((await api.call("read_entry",{id})).name,"app.cpp");
 const replaced=await api.call("replace_attachment",{id,name:"app.cpp",content:"int main(){return 1;}"});
 await assert.rejects(api.call("read_entry",{id}),/not_found/);
 assert.equal((await api.call("read_attachment",{id:replaced.items[0].id})).text,"int main(){return 1;}");
 await api.call("delete_attachment",{id:replaced.items[0].id});await assert.rejects(api.call("read_entry",{id:replaced.items[0].id}),/not_found/);
 canWrite=false;await assert.rejects(api.call("delete_attachment",{id:"old"}),/file_permission_denied/);
});
test("foreign file IDs and revoked consent cannot mutate or package content",async()=>{
 let active=true,writes=0;
 const api=createChatAgentAPI({rows:[source],canWrite:()=>true,valid:()=>active,readAttachment:async()=>{active=false;return new Blob(["old"])},mutate:async()=>{writes++;return {}}});
 await assert.rejects(api.call("delete_attachment",{id:"elsewhere"}),/not_found/);
 await assert.rejects(api.call("create_attachment",{name:"a.zip",entries:[{name:"x.cpp",source_id:"elsewhere"}]}),/not_attachment/);
 await assert.rejects(api.call("create_attachment",{name:"a.zip",entries:[{name:"x.cpp",source_id:"old"}]}),/scope_expired/);
 assert.equal(writes,0);
});
test("denied mutation does not change local snapshot, partial replacement preserves old and new",async()=>{
 const api=createChatAgentAPI({rows:[source],canWrite:()=>true,mutate:async({operation,artifact})=>{
 if(operation==="delete_attachment")throw Object.assign(new Error("denied"),{code:"user_denied"});
 return {status:"replacement_saved_original_retained",rows:[{...source,id:"new",name:artifact.name,size:artifact.blob.size}]};
 }});
 await assert.rejects(api.call("delete_attachment",{id:"old"}),/denied/);
 const r=await api.call("replace_attachment",{id:"old",name:"new.cpp",content:"new"});
 assert.equal(r.status,"replacement_saved_original_retained");assert.equal((await api.call("list_entries")).items.length,2);
});
test("PDF and ZIP reads stay within current attachment scope",async()=>{
 const zip=makeZip([{name:"a.cpp",content:"hello"}]),pdf=new Blob(["%PDF"],{type:"application/pdf"});
 const rows=[{...source,id:"zip",name:"project.zip",size:zip.size},{...source,id:"pdf",name:"a.pdf",size:pdf.size}];
 const api=createChatAgentAPI({rows,readAttachment:r=>r.id==="zip"?zip:pdf,readPdf:async(b,page,offset)=>({page,text:"notes",next:null,offset})});
 assert.equal((await api.call("read_zip",{id:"zip",member:"a.cpp"})).text,"hello");
 assert.equal((await api.call("read_pdf",{id:"pdf",page:1})).text,"notes");
 await assert.rejects(api.call("read_pdf",{id:"elsewhere",page:1}),/not_found/);
 await assert.rejects(api.call("read_pdf",{id:"pdf",page:0}),/invalid_range/);
});
test("PDF reader releases document and reports empty scanned pages",async()=>{
 let destroyed=0,cleaned=0,options;
 const load=async()=>({getDocument:o=>{options=o;return {promise:Promise.resolve({numPages:2,getPage:async page=>({getTextContent:async()=>({items:page===1?[{str:"abc",hasEOL:true}]:[]}),cleanup(){cleaned++}})}),async destroy(){destroyed++}}}});
 const b=new Blob(["%PDF"]),signal=new AbortController().signal;
 assert.equal((await readAgentPdf(b,1,0,signal,load)).text,"abc\n");assert.equal(options.isEvalSupported,false);
 assert.equal((await readAgentPdf(b,2,0,signal,load)).imageOnly,true);
 assert.equal(destroyed,2);assert.equal(cleaned,2);
});
test("workspace integrates approval, rechecks scope and preserves sync bridge limitations",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8"),w=read("workspace.js"),h=read("index.html");
 assert.match(w,/if\(bridge&&operation!=="create_attachment"\)throw agentError\("sync_file_mutation_blocked"\)/);
 assert.match(w,/await confirmAgentFile/);assert.match(w,/await add\(\);try\{await remove\(\)\}/);
 assert.match(w,/agentFiles=false;cancelAgent\("route"\)/);
 assert.match(h,/id="wsAgentFileToggle"/);assert.match(h,/class="aiAgentAdvanced"/);
});
