import test from "node:test";
import assert from "node:assert/strict";
import {planPreparedLogicalMove} from "../repository-placement-ui-move.js";
const id=n=>"repo_"+String(n).padStart(36,"0");
const index={schema:1,owner:"alice",revision:4,entries:[
 {id:id(1),parentId:null,storagePath:[id(1)],revision:1},
 {id:id(2),parentId:null,storagePath:[id(2)],revision:2},
 {id:id(3),parentId:id(1),storagePath:[id(1),id(3)],revision:3},
 {id:id(4),parentId:id(3),storagePath:[id(1),id(3),id(4)],revision:0}
]};
test("prepare reference move preserves physical storage paths and revision",()=>{
 const before=JSON.stringify(index);
 const prepared=planPreparedLogicalMove(index,id(1),id(2),[id(3)]);
 assert.equal(prepared.revision,4);
 assert.deepEqual(prepared.expectedRevisions,{[id(3)]:3});
 assert.equal(JSON.stringify(index),before);
});
test("reject unrelated source, cycle, duplicate, no-op and missing destination",()=>{
 assert.throws(()=>planPreparedLogicalMove(index,id(2),id(2),[id(3)]),/placement_source_changed/);
 assert.throws(()=>planPreparedLogicalMove(index,id(1),id(4),[id(3)]),/placement_cycle/);
 assert.throws(()=>planPreparedLogicalMove(index,id(1),id(2),[id(3),id(3)]),/placement_invalid_move/);
 assert.throws(()=>planPreparedLogicalMove(index,id(1),id(1),[id(3)]),/placement_invalid_move/);
 assert.throws(()=>planPreparedLogicalMove(index,id(1),id(99),[id(3)]),/placement_repository_not_found/);
});
