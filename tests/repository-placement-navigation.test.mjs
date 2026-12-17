import test from "node:test";
import assert from "node:assert/strict";
import {logicalBreadcrumb,listLogicalRepositories,logicalRepositoryScope} from "../repository-placement-navigation.js";
const id=n=>"repo_"+String(n).padStart(36,"0");
const entries=[
 {id:id(1),parentId:null,storagePath:[id(1)],revision:0},
 {id:id(2),parentId:null,storagePath:[id(2)],revision:0},
 {id:id(3),parentId:id(2),storagePath:[id(1),id(3)],revision:1}
];
const index={schema:1,owner:"alice",revision:1,entries};
const node=(manifest,children={})=>({
 async getDirectoryHandle(name){assert.equal(name,"repositories");return {
  async getDirectoryHandle(child){if(!children[child])throw Object.assign(Error("missing"),{name:"NotFoundError"});return children[child]}
 }},
 async getFileHandle(name){assert.equal(name,"repository.json");return {manifest}}
});
const leaf=node({id:id(3),owner:"alice",schema:1,name:"moved",description:"",icon:"folder"});
const root=node(null,{
 [id(1)]:node({id:id(1),owner:"alice",schema:1,name:"original",description:"",icon:"folder"},{[id(3)]:leaf}),
 [id(2)]:node({id:id(2),owner:"alice",schema:1,name:"destination",description:"",icon:"folder"})
});
const readManifest=async file=>file.manifest;
test("logical listing displays moved repository only under destination",async()=>{
 const source=await listLogicalRepositories(root,"alice",index,id(1),{readManifest});
 const destination=await listLogicalRepositories(root,"alice",index,id(2),{readManifest});
 assert.deepEqual(source,[]);
 assert.deepEqual(destination.map(row=>row.id),[id(3)]);
 assert.deepEqual(logicalBreadcrumb(index,id(3)),[id(2),id(3)]);
});
test("logical listing rejects wrong owner and missing parent",async()=>{
 await assert.rejects(listLogicalRepositories(root,"bob",index,null,{readManifest}),/placement_owner_or_revision/);
 await assert.rejects(listLogicalRepositories(root,"alice",index,id(9),{readManifest}),/placement_repository_not_found/);
});

test("logical scope uses original physical child directory",async()=>{
 const {scope,directory,breadcrumb}=await logicalRepositoryScope(root,"alice",index,id(3),{readManifest});
 assert.equal(directory,leaf);
 assert.deepEqual(breadcrumb,[id(2),id(3)]);
 const childDir=await scope.getDirectoryHandle("repositories");
 assert.equal(typeof childDir.getDirectoryHandle,"function");
 assert.throws(()=>scope.getDirectoryHandle("other"),/placement_invalid_scope/);
});
