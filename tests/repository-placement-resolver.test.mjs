import test from "node:test";
import assert from "node:assert/strict";
import {resolvePhysicalRepository,physicalChildrenPath} from "../repository-placement-resolver.js";
import {planLogicalMove} from "../repository-placement.js";
const id=n=>"repo_"+String(n).padStart(36,"0");
function directory(manifest,children={}){
 return {
  async getDirectoryHandle(name){
   if(name==="repositories")return {getDirectoryHandle:async child=>{
     if(!children[child])throw Object.assign(Error("missing"),{name:"NotFoundError"});
     return children[child];
   }};
   throw Error("invalid_directory");
  },
  async getFileHandle(name){
   if(name!=="repository.json")throw Error("invalid_manifest_name");
   return {value:manifest};
  }
 };
}
const leaf=directory({id:id(3),owner:"alice"});
const parent=directory({id:id(1),owner:"alice"},{[id(3)]:leaf});
const root=directory(null,{[id(1)]:parent});
const index={schema:1,revision:0,entries:[
 {id:id(1),parentId:null,storagePath:[id(1)],revision:0},
 {id:id(3),parentId:id(1),storagePath:[id(1),id(3)],revision:0}
]};
const options={owner:"alice",readManifest:async f=>f.value};
test("logical relocation keeps verified physical nested directory",async()=>{
 const moved=planLogicalMove({...index,entries:[...index.entries,{id:id(2),parentId:null,storagePath:[id(2)],revision:0}]},[id(3)],id(2));
 const found=await resolvePhysicalRepository(root,moved,id(3),options);
 assert.equal(found.directory,leaf);
 assert.equal(found.entry.parentId,id(2));
 assert.deepEqual(found.entry.storagePath,[id(1),id(3)]);
});
test("missing repository fails closed",async()=>{
 await assert.rejects(resolvePhysicalRepository(root,index,id(9),options),/placement_repository_not_found/);
});
test("owner mismatch fails closed",async()=>{
 await assert.rejects(resolvePhysicalRepository(root,index,id(3),{...options,owner:"bob"}),/placement_physical_identity_mismatch/);
});
test("physical child path validates components",()=>{
 assert.deepEqual(physicalChildrenPath([id(1)],id(3)),[id(1),id(3)]);
 assert.throws(()=>physicalChildrenPath(["../bad"],id(3)),/placement_invalid_storage_path/);
});
