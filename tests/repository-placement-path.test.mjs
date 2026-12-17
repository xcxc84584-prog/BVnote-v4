import test from "node:test";
import assert from "node:assert/strict";
import {validatePlacementIndex} from "../repository-placement.js";
const id=n=>"repo_"+String(n).padStart(36,"0");
const entry=(n,path)=>({id:id(n),parentId:null,storagePath:path,revision:0});
test("rejects empty or mismatched physical storage paths",()=>{
 for(const path of [[],[id(2)],[id(1),id(1)]])
   assert.throws(()=>validatePlacementIndex({schema:1,entries:[entry(1,path)]}),/placement_invalid_entry/);
});
test("rejects multiple entries claiming same physical path",()=>{
 const index={schema:1,entries:[entry(1,[id(1)]),entry(2,[id(1)])]};
 assert.throws(()=>validatePlacementIndex(index),/placement_invalid_entry/);
});
