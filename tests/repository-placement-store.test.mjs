import test from "node:test";
import assert from "node:assert/strict";
import {initializePlacement,readPlacement,movePlacement} from "../repository-placement-store.js";
const id=n=>"repo_"+String(n).padStart(36,"0");
function fakeRoot(){
 const files=new Map();
 let failHead=false;
 return {
   files,
   failNextHead(){failHead=true},
   async getFileHandle(name,{create=false}={}){
     if(!files.has(name)){if(!create)throw Object.assign(Error("missing"),{name:"NotFoundError"});files.set(name,"")}
     return {
       async getFile(){return {text:async()=>files.get(name)}},
       async createWritable(){let buffer="";return {
         async write(value){buffer=String(value)},
         async close(){if(failHead&&name===".cluster-note-placement-head.json"){failHead=false;throw Error("interrupted")}files.set(name,buffer)},
         async abort(){}
       }}
     };
   }
 };
}
const initial=()=>({entries:[
 {id:id(1),parentId:null,storagePath:[id(1)],revision:0},
 {id:id(2),parentId:null,storagePath:[id(2)],revision:0}
]});
test("logical move persists without modifying physical storage path",async()=>{
 const root=fakeRoot(),owner="owner";
 await initializePlacement(root,owner,initial());
 await movePlacement(root,owner,[id(1)],id(2),{[id(1)]:0});
 const result=await readPlacement(root,owner);
 assert.equal(result.entries[0].parentId,id(2));
 assert.deepEqual(result.entries[0].storagePath,[id(1)]);
 assert.equal(result.revision,1);
});
test("interrupted head write preserves last committed generation",async()=>{
 const root=fakeRoot(),owner="owner";
 await initializePlacement(root,owner,initial());
 root.failNextHead();
 await assert.rejects(movePlacement(root,owner,[id(1)],id(2)),/interrupted/);
 const result=await readPlacement(root,owner);
 assert.equal(result.revision,0);
 assert.equal(result.entries[0].parentId,null);
});
test("reject stale move and owner mismatch",async()=>{
 const root=fakeRoot();await initializePlacement(root,"owner",initial());
 await assert.rejects(movePlacement(root,"other",[id(1)],id(2)),/placement_owner_or_revision|placement_head_invalid/);
 await assert.rejects(movePlacement(root,"owner",[id(1)],id(2),{[id(1)]:2}),/placement_revision_conflict/);
});

test("precommit verification failure leaves logical index unchanged",async()=>{
 const root=fakeRoot(),owner="owner";
 await initializePlacement(root,owner,initial());
 await assert.rejects(
  movePlacement(root,owner,[id(1)],id(2),{},async()=>{throw Error("destination_invalid")}),
  /destination_invalid/
 );
 const index=await readPlacement(root,owner);
 assert.equal(index.revision,0);
 assert.equal(index.entries[0].parentId,null);
});

test("tampered active snapshot fails closed",async()=>{
 const root=fakeRoot(),owner="owner";
 await initializePlacement(root,owner,initial());
 const slot=".cluster-note-placement-0.json";
 const original=JSON.parse(root.files.get(slot));
 original.entries[0].parentId=id(2);
 root.files.set(slot,JSON.stringify(original));
 await assert.rejects(readPlacement(root,owner),/placement_snapshot_integrity/);
});
test("legacy head without digest remains readable",async()=>{
 const root=fakeRoot(),owner="owner";
 await initializePlacement(root,owner,initial());
 const key=".cluster-note-placement-head.json";
 const head=JSON.parse(root.files.get(key));
 delete head.digest;
 root.files.set(key,JSON.stringify(head));
 assert.equal((await readPlacement(root,owner)).revision,0);
});

test("head points to exact committed snapshot after move",async()=>{
 const root=fakeRoot(),owner="owner";
 await initializePlacement(root,owner,initial());
 const moved=await movePlacement(root,owner,[id(1)],id(2));
 const head=JSON.parse(root.files.get(".cluster-note-placement-head.json"));
 const snapshot=JSON.parse(root.files.get(".cluster-note-placement-"+head.slot+".json"));
 assert.equal(head.revision,moved.revision);
 assert.equal(head.digest,JSON.stringify(snapshot));
 assert.equal(snapshot.entries[0].parentId,id(2));
});
test("cloud placement uses one conditional snapshot and preserves old state on failed publication",async()=>{
 const root=fakeRoot(),head=".cluster-note-placement-head.json";
 root.createExclusiveFile=async(name,value)=>{if(root.files.has(name))throw Error("exists");root.files.set(name,value)};
 await initializePlacement(root,"owner",initial());
 assert.equal(JSON.parse(root.files.get(head)).format,"snapshot");
 assert.equal(root.files.size,1);
 root.failNextHead();
 await assert.rejects(movePlacement(root,"owner",[id(1)],id(2)),/interrupted/);
 assert.equal((await readPlacement(root,"owner")).revision,0);
 await movePlacement(root,"owner",[id(1)],id(2));
 assert.equal((await readPlacement(root,"owner")).entries[0].parentId,id(2));
 assert.equal(root.files.size,1);
});
