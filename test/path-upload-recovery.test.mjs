import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,appendFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {createHash} from "node:crypto";
import {createPathUploads} from "../tools/path-upload.mjs";
const digest=b=>createHash("sha256").update(b).digest("hex");
test("persistent upload resumes only the acknowledged offset and checks actor, policy and final hash",async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),"cluster-upload-test-"));
 const data=Buffer.from("hello world"),first=data.subarray(0,5),second=data.subarray(5);
 let authorized=true,commits=0;
 const config={storageDir:dir,authorize:async(p,v,previous)=>{if(!authorized)throw Error("permission_denied");return previous||{path:p,version:v}},commit:async(target,h,total,sha)=>{const b=Buffer.alloc(total);await h.read(b,0,total,0);assert.equal(digest(b),sha);assert.deepEqual(b,data);commits++;return {ok:true}}};
 const actor={actor:"A"};let api=createPathUploads(config);
 try{
  const s=await api.call("start",{path:"file.txt",total:data.length,sha256:digest(data)},actor);
  const c={session:s.session,offset:0,content:first.toString("base64"),sha256:digest(first)};
  assert.equal((await api.call("chunk",c,actor)).nextOffset,5);await api.close();
  // Simulate a crash after appending bytes but before publishing the next checkpoint.
  await appendFile(path.join(dir,s.session,"payload"),Buffer.from("garbage"));
  api=createPathUploads(config);
  await assert.rejects(api.call("status",{session:s.session},{actor:"B"}),/upload_not_found/);
  authorized=false;await assert.rejects(api.call("status",{session:s.session},actor),/permission_denied/);
  authorized=true;assert.equal((await api.call("status",{session:s.session},actor)).nextOffset,5);
  await assert.rejects(api.call("chunk",c,actor),/invalid_chunk/);
  assert.equal((await api.call("chunk",{session:s.session,offset:5,content:second.toString("base64"),sha256:digest(second)},actor)).nextOffset,data.length);
  assert.equal((await api.call("finish",{session:s.session},actor)).done,true);assert.equal(commits,1);
  await assert.rejects(api.call("finish",{session:s.session},actor),/upload_not_found/);
 }finally{await api.close();await rm(dir,{recursive:true,force:true})}
});
