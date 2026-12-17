import {test} from "node:test";
import assert from "node:assert/strict";
import {loginVisitor,readVisitor,cleanupExpiredVisitor,validVisitor,visitorRoot,purgeVisitor} from "../visitor-session.js";
import {featureDenial} from "../feature-access.js";
import {visitorAlias,validVisitorClaim,visitorRoute,visitorFeedbackId} from "../server/visitor.js";
const record=(generation="00000000-0000-4000-8000-000000000001")=>({generation,slot:1,sub:"visitor:"+generation,name:"visitor(1)",expiresAt:Date.now()+604800000,token:"signed"});
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
test("visitor login uses server result and renews the same generation",async()=>{const storage=memory(),v=record();let header;const fetcher=async(_,options)=>{header=options.headers.Authorization;return Response.json(v)};assert.equal((await loginVisitor({storage,fetcher})).sub,v.sub);assert.equal(header,undefined);await loginVisitor({storage,fetcher});assert.equal(header,"Bearer signed");assert.equal(readVisitor(storage).generation,v.generation)});
test("expired slot is purged before a new generation uses the same name",async()=>{const storage=memory(),old=record(),next=record("00000000-0000-4000-8000-000000000002");await loginVisitor({storage,fetcher:async()=>Response.json(old)});let purged=false;const p=await loginVisitor({storage,purge:async v=>{assert.equal(v.sub,old.sub);purged=true},fetcher:async(_,o)=>o.headers.Authorization?new Response(null,{status:401}):(assert.ok(purged),Response.json(next))});assert.equal(p.name,old.name);assert.notEqual(p.generation,old.generation)});
test("server outage does not purge visitor data or create a fake account",async()=>{const storage=memory(),v=record();await loginVisitor({storage,fetcher:async()=>Response.json(v)});await assert.rejects(loginVisitor({storage,fetcher:async()=>new Response(null,{status:503}),purge:()=>assert.fail("purged")}),/visitorUnavailable/);assert.deepEqual(readVisitor(storage),v)});
test("rejects forged or inconsistent visitor profiles and isolates feature access",()=>{const v=record();assert.ok(validVisitor(v));assert.ok(validVisitorClaim(v));assert.equal(visitorAlias(1),v.name);assert.ok(!validVisitor({...v,name:"other"}));assert.ok(!validVisitorClaim({...v,sub:"visitor:other"}));assert.equal(featureDenial("study",{visitor:true}),null);for(const f of ["aiKey","mcpAgent","collaboration","repositoryBackup"])assert.equal(featureDenial(f,{visitor:true,member:true,developer:true}),"feature_disabled")});
test("only the generation directory is opened and deleted",async()=>{const v=record(),calls=[];const dir={getDirectoryHandle:async(...a)=>{calls.push(a);return dir},removeEntry:async(...a)=>calls.push(a)};const storage={getDirectory:async()=>dir};await visitorRoot(v,storage);await purgeVisitor(v,storage);assert.deepEqual(calls.map(a=>a[0]),["cluster-note-visitors",v.generation,"cluster-note-visitors",v.generation]);assert.equal(calls.at(-1)[1].recursive,true)});
test("visitor claims cannot access member routes; status cannot renew",async()=>{const queries=[];const sql=async(s)=>{queries.push(s.join("?"));return [{ready:true,expires_at:new Date(Date.now()+60000).toISOString()}]};const claim=record();const access={claim};const r=await visitorRoute(new Request("https://example.test/user/repository-backup",{method:"POST"}),sql,access);assert.equal(r.status,403);const status=await visitorRoute(new Request("https://example.test/visitor/status"),sql,access);assert.equal(status.status,200);assert.ok(queries.every(q=>!q.includes("UPDATE")&&!q.includes("INSERT")))});

test("startup cleanup confirms expiry with status without renewing or allocating",async()=>{const storage=memory(),v=record();await loginVisitor({storage,fetcher:async()=>Response.json(v)});const key="cluster-note.visitor-session";storage.setItem(key,JSON.stringify({...v,expiresAt:Date.now()-1}));let purged=false;assert.equal(await cleanupExpiredVisitor({storage,fetcher:async(url,opts)=>{assert.ok(url.endsWith("/visitor/status"));assert.equal(opts.method,undefined);return new Response(null,{status:401})},purge:async old=>{assert.equal(old.sub,v.sub);purged=true}}),true);assert.ok(purged);assert.equal(readVisitor(storage),null)});

test("visitor feedback validates payload and gates all writes by the current lease",async()=>{
 const claim=record(),payload={id:crypto.randomUUID(),rating:4,subject:" Subject ",content:" Feedback "};
 const request=()=>new Request("https://example.test/user/feedback",{method:"POST"});
 const queries=[],fake=async(parts,...args)=>{queries.push({text:parts.join("?"),args});return queries.length===1?[{ready:true}]:[{active:true,attempts:1,accepted:true}]};
 const result=await visitorRoute(request(),fake,{claim,body:async()=>payload});
 assert.equal(result.status,200);assert.deepEqual(await result.json(),{ok:true});
 const q=queries[1];assert.match(q.text,/generation=\?::uuid AND expires_at>clock_timestamp\(\) FOR UPDATE/);
 assert.match(q.text,/cn_feedback_receipts/);assert.match(q.text,/cn_feedback_latest/);assert.match(q.text,/left\(l.event,length/);
 assert.ok(q.args.includes(claim.generation));assert.ok(q.args.includes("visitor(1)"));assert.ok(q.args.includes("visitor.event:"+claim.generation+":"));
 assert.ok(q.args.includes("visitor.feedback:"+claim.generation+":"+await visitorFeedbackId(claim.generation,payload.id)));
 assert.ok(q.args.includes("Subject"));assert.ok(q.args.includes("Feedback"));
 const invalid=await visitorRoute(request(),async()=>[{ready:true}],{claim,body:async()=>({...payload,rating:9})});assert.equal(invalid.status,400);
 const forged=await visitorRoute(request(),async()=>[{ready:true}],{claim:{...claim,sub:"visitor:forged"},body:async()=>payload});assert.equal(forged.status,401);
 for(const [value,status] of [[{active:false,attempts:0,accepted:false},401],[{active:true,attempts:999,accepted:false},429],[{active:true,attempts:999,accepted:true},200]]){
  const sql=async(parts)=>parts.join("").includes("to_regclass")?[{ready:true}]:[value];
  assert.equal((await visitorRoute(request(),sql,{claim,body:async()=>payload})).status,status);
 }
 const a=await visitorFeedbackId(claim.generation,payload.id),b=await visitorFeedbackId(record("00000000-0000-4000-8000-000000000002").generation,payload.id);
 assert.equal(a,await visitorFeedbackId(claim.generation,payload.id));assert.notEqual(a,b);
});
