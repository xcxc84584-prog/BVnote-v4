import test from "node:test";
import assert from "node:assert/strict";
import {CORE} from "../linkcore.js";
import {makeZip,zipBlobEntry} from "../agent-artifacts.js";
import {readMapZip,subtreePlacement} from "../study-map-zip.js";
import {studyStore} from "../study-store.js";


import {writeStorageFile} from "../storage-json.js";
import {attachmentFiles,limits as C} from "../study-model.js";
const tag=CORE.version.replaceAll(".","");
const {createRepository,listRepositories,workspaceDirectory}=await import("../repositories.js?v="+tag);
const {registerStorageRoot,storageDescriptor}=await import("../storage-provider.js?v="+tag);
const R=CORE.repositories,W=CORE.workspace;
const icon=R.icons[0],message={kind:"text",role:"agent",agentName:"Test",text:"測試",createdAt:"2026-01-01T00:00:00.000Z",pinned:true};
const file={name:"notes.md",mime:"text/markdown",size:4,member:"data-000001"};
const data=()=>({schema:"cluster-note-map",version:1,nodes:[
 {id:"n0",type:"root",parent:null,x:10,y:20,name:"Source",description:"Description",icon,avatar:null,messages:[message]},
 {id:"n1",type:"attachment",parent:"n0",x:10,y:120,name:"Notes",files:[file]},
 {id:"n2",type:"chat",parent:"n1",x:80,y:220,name:"Child",description:"",icon,avatar:null,messages:[]}
],links:[["n0","n2"]]});
async function zip(manifest=data(),extra=true){const entries=[await zipBlobEntry("map.json",new Blob([JSON.stringify(manifest)]),()=>true)];if(extra)entries.push(await zipBlobEntry("data-000001",new Blob(["test"]),()=>true));return makeZip(entries)}
const missing=()=>new DOMException("Not found","NotFoundError");
class MemoryFile{
 kind="file";data=new File([],"empty");
 constructor(name){this.name=name}
 async getFile(){return this.data}
 async createWritable(){const parts=[],self=this;return {write:async x=>parts.push(x),close:async()=>{self.data=new File(parts,self.name)},abort:async()=>{}}}
}
class MemoryDir{
 kind="directory";children=new Map();
 constructor(name){this.name=name}
 async *entries(){yield* this.children.entries()}
 async isSameEntry(dir){return dir===this}
 async getDirectoryHandle(n,{create=false}={}){return this.get(n,create,MemoryDir)}
 async getFileHandle(n,{create=false}={}){return this.get(n,create,MemoryFile)}
 get(n,create,T){if(create&&this.fail===n){this.fail=null;throw Error("injected")}if(!this.children.has(n)&&create)this.children.set(n,new T(n));const e=this.children.get(n);if(!e)throw missing();if(!(e instanceof T))throw Error("type");return e}
 async removeEntry(n,{recursive=false}={}){const e=this.children.get(n);if(!e)throw missing();if(e.kind==="directory"&&e.children.size&&!recursive)throw Error("not empty");this.children.delete(n)}
}
async function fixture(){
 const owner="fixture",root=new MemoryDir("root");
 await writeStorageFile(root,CORE.storage.manifest,JSON.stringify({owner,schema:CORE.schema}));
 registerStorageRoot(root,storageDescriptor({provider:"local",owner,rootId:crypto.randomUUID()}));
 const map=await createRepository(root,owner,{name:"Destination",repositoryType:"Map"}),store=await studyStore(root,owner,map,()=>true);
 await store.add({name:"Existing"},map.id);
 return {root,owner,map,store,dir:await workspaceDirectory(root,owner,map.id)};
}
test("Map archive validates graph, attachment contents and placement",async()=>{
 const archive=await readMapZip(await zip());assert.equal(archive.root,"n0");assert.equal(await archive.nodes[1].files[0].file.text(),"test");assert.equal(archive.nodes[0].messages[0].row.role,"agent");
 const graph={nodes:[{id:"existing",parent:null,x:0,y:0}]};const positions=subtreePlacement(graph,archive);assert.equal(positions.get("n1").y-positions.get("n0").y,100);assert.ok(positions.get("n0").x>C.width);
});
test("rejects cycles, missing parents, duplicate root/links, unsafe entries, unknown blobs and CRC corruption",async()=>{
 for(const mutate of [
  d=>d.nodes[1].parent="n2",d=>d.nodes[2].parent="missing",d=>{d.nodes[1].type="root";d.nodes[1].parent=null},d=>d.links.push(["n2","n0"]),d=>d.nodes[1].files[0]={...file,name:"../bad"},d=>d.nodes[1].files[0]={...file,member:"missing"},d=>d.nodes[1].files[0]={...file,size:5},d=>d.nodes.pop()
 ]){const d=structuredClone(data());mutate(d);await assert.rejects(readMapZip(await zip(d)))}
 await assert.rejects(readMapZip(await zip(data(),false)));
 const bad=new Uint8Array(await (await zip()).arrayBuffer());bad[40]^=1;await assert.rejects(readMapZip(new Blob([bad])));
});
test("import grafts source root as a Chat, retains existing nodes and supports repeat import with fresh IDs",async()=>{
 const {root,owner,map,store}=await fixture(),before=structuredClone(store.graph);
 let result=await store.importArchive(await zip());
 const first=store.graph.nodes.find(n=>n.id===result.id);
 assert.equal(first.parent,map.id);assert.equal(store.rows.get(first.id).name,"Source");assert.equal(store.rows.get(first.id).repositoryType,undefined);
 assert.equal(store.graph.nodes.length,5);assert.deepEqual(store.graph.nodes.slice(0,before.nodes.length),before.nodes);
 const att=store.graph.nodes.find(n=>n.parent===first.id),child=store.graph.nodes.find(n=>n.parent===att.id);
 assert.equal(await (await store.readAttachment(att.id,attachmentFiles(att)[0].id)).text(),"test");
 assert.deepEqual(store.graph.links,[[first.id,child.id]]);
 const dir=await workspaceDirectory(store.scope,owner,first.id),entries=await dir.getDirectoryHandle(W.entries);let saved;
 for await(const [,h] of entries.entries())saved=JSON.parse(await (await h.getFile()).text());
 assert.equal(saved.text,"測試");assert.equal(saved.pinned,true);assert.equal(saved.role,"agent");
 const second=await store.importArchive(await zip());assert.notEqual(second.id,first.id);assert.equal(store.graph.nodes.length,8);
 assert.equal((await listRepositories(root,owner)).length,1);
 const reopened=await studyStore(root,owner,map,()=>true);assert.equal(reopened.graph.nodes.length,8);assert.ok(reopened.graph.nodes.filter(n=>n.parent===map.id).length>=3);
 const exported=await readMapZip(await reopened.exportArchive());
 assert.equal(exported.nodes.length,8);assert.equal(exported.nodes.filter(n=>n.type==="root").length,1);assert.equal(exported.nodes.filter(n=>n.name==="Source").length,2);
});
test("failed validation and failed graph publication do not change existing map or leave created children",async()=>{
 const {store,dir,owner}=await fixture(),before=structuredClone(store.graph);
 const invalid=data();invalid.nodes[2].parent="missing";await assert.rejects(store.importArchive(await zip(invalid)));assert.deepEqual(store.graph,before);
 dir.fail=C.file;await assert.rejects(store.importArchive(await zip()),/injected/);
 assert.deepEqual(store.graph,before);assert.equal((await listRepositories(store.scope,owner)).length,1);
 const files=await dir.getDirectoryHandle(C.attachments);assert.equal(files.children.size,0);
});
