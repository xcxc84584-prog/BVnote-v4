import test from "node:test";
import assert from "node:assert/strict";
import {runtimeToolsForChat} from "../../agent-runtime-tools.js";
import {respondAi} from "../ai-agent-response.js";
import {CORE} from "../../linkcore.js";
const C=CORE.agentAPI.ai,key="sk-example";
const req=b=>new Request("https://example.test"+C.responsePath,{method:"POST",body:JSON.stringify(b)});
const data={profile:C.profile,key,localDocuments:true,input:[{role:"user",content:"hello"}]};
test("authenticated handler forwards only fixed model and read-only tool schemas",async()=>{
 const r=await respondAi(req({...data,model:"other",tools:[{type:"web_search"}]}),async(url,opts)=>{const b=JSON.parse(opts.body);assert.equal(url,C.responsesUrl);assert.equal(b.model,C.model);assert.equal(b.store,false);assert.equal(opts.headers.Authorization,"Bearer "+key);assert.deepEqual(b.tools.map(t=>t.name),runtimeToolsForChat(false,true).map(t=>t.name));return Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text:"OK"}]}]})});
 assert.equal(r.status,200);assert.equal((await r.json()).status,"completed");
});
test("invalid input and upstream authentication errors are redacted",async()=>{
 const r=await respondAi(req(data),async()=>new Response(key,{status:401}));assert.equal(r.status,422);assert.ok(!(await r.text()).includes(key));
 assert.equal((await respondAi(req({...data,input:[{role:"system",content:"bad"}]}),()=>{throw Error("unexpected")})).status,400);
});

test("file mutations are opt-in and tool list cannot be supplied by client",async()=>{const r=await respondAi(req({...data,fileActions:true,tools:[{name:"shell"}]}),async(url,opts)=>{const b=JSON.parse(opts.body);assert.equal(b.max_output_tokens,C.fileOutputTokens);assert.equal(b.tools.length,runtimeToolsForChat(true,true).length);for(const n of ["create_attachment","rename_attachment","replace_attachment","delete_attachment"])assert.ok(b.tools.some(t=>t.name===n));assert.ok(!b.tools.some(t=>t.name==="shell"));return Response.json({status:"completed",output:[]})});assert.equal(r.status,200)});

test("cloud/default requests retain previous tools and cannot submit multimodal outputs",async()=>{const body={...data,localDocuments:false};const r=await respondAi(req(body),async(url,opts)=>{assert.deepEqual(JSON.parse(opts.body).tools.map(t=>t.name),runtimeToolsForChat(false,false).map(t=>t.name));return Response.json({status:"completed",output:[]})});assert.equal(r.status,200);assert.equal((await respondAi(req({...body,input:[...body.input,{type:"function_call_output",call_id:"x",output:[{type:"input_image",image_url:"data:image/png;base64,AAAA"}]}]}),()=>{throw Error("unexpected")})).status,400)});

test("local multimodal output is forwarded as native data and external references are rejected",async()=>{const body={...data,input:[...data.input,{type:"function_call_output",call_id:"img",output:[{type:"input_image",detail:"auto",image_url:"data:image/png;base64,AAAA"}]}]};const ok=await respondAi(req(body),async(url,opts)=>{assert.equal(JSON.parse(opts.body).input.at(-1).output[0].type,"input_image");return Response.json({status:"completed",output:[]})});assert.equal(ok.status,200);body.input.at(-1).output[0].file_id="file-other";assert.equal((await respondAi(req(body),()=>{throw Error("unexpected")})).status,400)});

test("autonomy validates level and reserves tool-free finalization",async()=>{const r=await respondAi(req({...data,level:7,finalize:true}),async(url,opts)=>{const b=JSON.parse(opts.body);assert.equal(b.tool_choice,"none");assert.equal(b.max_output_tokens,32768);return Response.json({status:"completed",output:[],usage:{input_tokens:10,output_tokens:20}})});assert.equal(r.status,200);assert.equal((await r.json()).usage.output_tokens,20);assert.equal((await respondAi(req({...data,level:9}),()=>{throw Error("unexpected")})).status,400)});

test("L8 omits application output cap and preserves truncation reason",async()=>{const r=await respondAi(req({...data,level:8}),async(url,opts)=>{const b=JSON.parse(opts.body);assert.equal(Object.hasOwn(b,"max_output_tokens"),false);return Response.json({status:"incomplete",incomplete_details:{reason:"max_output_tokens"},output:[]})});assert.equal((await r.json()).incomplete_details.reason,"max_output_tokens")});
