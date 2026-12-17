import test from "node:test";
import assert from "node:assert/strict";
import {selectDescendants,translatePositions} from "../study-selection.js";
test("descendant selection traverses only reachable nodes",()=>{
 const nodes=[{id:"r",parent:null},{id:"a",parent:"r"},{id:"b",parent:"a"},{id:"c",parent:"r"}];
 assert.deepEqual([...selectDescendants(nodes,new Set(["a"]))].sort(),["a","b"]);
});
test("malformed cycles terminate and never select unknown IDs",()=>{
 const nodes=[{id:"a",parent:"b"},{id:"b",parent:"a"},{id:"c",parent:"b"}];
 assert.deepEqual([...selectDescendants(nodes,new Set(["a","missing"]))].sort(),["a","b","c"]);
});
test("batch coordinate move keeps relative offsets and does not mutate graph",()=>{
 const nodes=[{id:"a",x:10,y:20},{id:"b",x:40,y:80},{id:"c",x:5,y:6}];
 const next=translatePositions(nodes,new Set(["a","b"]),7,-4);
 assert.deepEqual(next.get("a"),{x:17,y:16});assert.deepEqual(next.get("b"),{x:47,y:76});
 assert.equal(next.has("c"),false);assert.deepEqual(nodes[0],{id:"a",x:10,y:20});
 assert.throws(()=>translatePositions(nodes,new Set(["a"]),Infinity,0));
});
