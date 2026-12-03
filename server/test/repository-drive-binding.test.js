import test from "node:test";
import assert from "node:assert/strict";
import {CORE} from "../../linkcore.js";
import {validScope,validDriveScope} from "../drive-oauth.js";
import {resolveRepositoryFolder} from "../repository-drive-binding.js";
const C=CORE.storageProvider.cloud,D=CORE.agentStorage;
function fake(){
 let count=0;const files=[];
 const drive=async(path,opts)=>{
  if(opts?.method==="POST"){const b=JSON.parse(opts.body);const f={...b,id:"f"+(++count),trashed:false,capabilities:{canAddChildren:true}};files.push(f);return f}
  const q=new URL(path,"https://example.test").searchParams.get("q");
  return {files:files.filter(f=>q.includes("'"+f.parents[0]+"' in parents")&&q.includes("name = '"+f.name+"'"))};
 };
 return {drive,files};
}
test("repository scope cannot be used for Agent grants",()=>{assert.equal(validDriveScope(C.bindingScope),true);assert.equal(validScope(C.bindingScope),false)});
test("nested root is created once and reused by ID",async()=>{const {drive,files}=fake();const a=await resolveRepositoryFolder(drive,{create:true});assert.equal(files.length,2);assert.equal(files[0].name,C.rootName);assert.equal(a.name,C.directory);assert.equal(a.parents[0],files[0].id);assert.equal((await resolveRepositoryFolder(drive,{create:true})).id,a.id);assert.equal(files.length,2);assert.equal((await resolveRepositoryFolder(drive,{expectedId:a.id})).id,a.id);await assert.rejects(resolveRepositoryFolder(drive,{expectedId:"other"}),/missing/)});
test("missing or ambiguous paths fail closed",async()=>{const {drive,files}=fake();await assert.rejects(resolveRepositoryFolder(drive),/missing/);assert.equal(files.length,0);await resolveRepositoryFolder(drive,{create:true});files.push({...files[1],id:"duplicate"});await assert.rejects(resolveRepositoryFolder(drive,{create:true}),/storage_conflict/)});

test("reuse bound root as parent without migrating existing legacy binding",async()=>{const {drive,files}=fake(),bound={id:"authorized-root",name:"ClusterNote",mimeType:D.folderMime,capabilities:{canAddChildren:true}};const legacy=await resolveRepositoryFolder(drive,{create:true});assert.equal((await resolveRepositoryFolder(drive,{expectedId:legacy.id,boundParent:bound})).id,legacy.id);const next=await resolveRepositoryFolder(drive,{create:true,boundParent:bound});assert.equal(next.parents[0],bound.id);assert.equal((await resolveRepositoryFolder(drive,{expectedId:next.id,boundParent:bound})).id,next.id);assert.equal(files.length,3);await assert.rejects(resolveRepositoryFolder(drive,{expectedId:"wrong",boundParent:bound}),/missing/)});
