import test from "node:test";
import assert from "node:assert/strict";
import {logicalNavigation,enterLogicalRepository,leaveLogicalRepository,restoreLogicalNavigation} from "../repository-placement-ui-navigation.js";
const id=n=>"repo_"+String(n).padStart(36,"0");
const index={schema:1,owner:"owner",revision:1,entries:[
 {id:id(1),parentId:null,storagePath:[id(1)],revision:0},
 {id:id(2),parentId:null,storagePath:[id(2)],revision:0},
 {id:id(3),parentId:id(2),storagePath:[id(1),id(3)],revision:1}
]};
test("card and table logical navigation follow moved parent, not physical path",()=>{
 const root=logicalNavigation(index);
 assert.deepEqual(root.children,[id(1),id(2)]);
 const destination=enterLogicalRepository(index,null,id(2));
 assert.deepEqual(destination.children,[id(3)]);
 const moved=enterLogicalRepository(index,id(2),id(3));
 assert.deepEqual(moved.path,[id(2),id(3)]);
 assert.deepEqual(leaveLogicalRepository(index,id(3)).path,[id(2)]);
 assert.deepEqual(restoreLogicalNavigation(index,[id(2),id(3)]).path,[id(2),id(3)]);
});
test("reject stale saved ancestry and unrelated navigation",()=>{
 assert.throws(()=>enterLogicalRepository(index,id(1),id(3)),/placement_navigation_not_child/);
 assert.throws(()=>restoreLogicalNavigation(index,[id(1),id(3)]),/placement_navigation_not_child/);
 assert.throws(()=>logicalNavigation(index,id(9)),/placement_repository_not_found/);
});
