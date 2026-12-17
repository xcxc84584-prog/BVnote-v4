import test from "node:test";
import assert from "node:assert/strict";
import {inventoryLegacyRepositories} from "../repository-placement-inventory.js";
const id=n=>"repo_"+String(n).padStart(36,"0");
function node(manifest,children={}){
 return {
  async getDirectoryHandle(name){
   assert.equal(name,"repositories");
   return {async getFileHandle(){throw Object.assign(Error("missing"),{name:"NotFoundError"})},
    async getDirectoryHandle(){throw Object.assign(Error("missing"),{name:"NotFoundError"})},
    async *entries(){for(const [name,handle] of Object.entries(children))yield [name,{kind:"directory",...handle}]}};
  },
  async getFileHandle(name){assert.equal(name,"repository.json");return {async getFile(){return {text:async()=>JSON.stringify(manifest)}}}}
 };
}
test("inventory builds stable paths and parents without mutations",async()=>{
 const child=node({id:id(2),owner:"alice"});
 const root=node(null,{[id(1)]:node({id:id(1),owner:"alice"},{[id(2)]:child})});
 const index=await inventoryLegacyRepositories(root,"alice");
 assert.deepEqual(index.entries.map(e=>e.storagePath),[[id(1)],[id(1),id(2)]]);
 assert.equal(index.entries[1].parentId,id(1));
});
test("inventory rejects duplicate IDs across branches",async()=>{
 const repeated=node({id:id(3),owner:"alice"});
 const root=node(null,{
  [id(1)]:node({id:id(1),owner:"alice"},{[id(3)]:repeated}),
  [id(2)]:node({id:id(2),owner:"alice"},{[id(3)]:repeated})
 });
 await assert.rejects(inventoryLegacyRepositories(root,"alice"),/placement_duplicate_repository_id/);
});
test("inventory rejects ownership mismatch and bounded scan",async()=>{
 const root=node(null,{[id(1)]:node({id:id(1),owner:"other"})});
 await assert.rejects(inventoryLegacyRepositories(root,"alice"),/placement_physical_identity_mismatch/);
 const good=node(null,{[id(1)]:node({id:id(1),owner:"alice"})});
 await assert.rejects(inventoryLegacyRepositories(good,"alice",{maxRepositories:0}),/placement_inventory_limit/);
});
