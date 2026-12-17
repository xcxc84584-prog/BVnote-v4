import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import {webcrypto} from "node:crypto";
import {CORE} from "../linkcore.js";
import {initializePlacement,readPlacement} from "../repository-placement-store.js";
import {ensureTableDirectory,createRepository,updateRepository,deleteRepositories,listRepositories,childRepositoryScope,workspaceDirectory,moveRepositoriesByReference,saveRepositoryOrder} from "../repositories.js";
globalThis.crypto??=webcrypto;
const id=n=>"repo_"+String(n).padStart(36,"0");
const missing=()=>Object.assign(Error("missing"),{name:"NotFoundError"});
class Directory{
 constructor(){this.kind="directory";this.items=new Map();this.reads=new Map()}
 async getDirectoryHandle(name,{create=false}={}){
  if(!this.items.has(name)){if(!create)throw missing();this.items.set(name,new Directory())}
  const item=this.items.get(name);if(item.kind!=="directory")throw Error("wrong_kind");return item;
 }
 async getFileHandle(name,{create=false}={}){
  this.reads.set(name,(this.reads.get(name)||0)+1);
  if(!this.items.has(name)){if(!create)throw missing();this.items.set(name,{kind:"file",data:""})}
  const item=this.items.get(name);if(item.kind!=="file")throw Error("wrong_kind");
  return {kind:"file",async getFile(){return new Blob([item.data])},async createWritable(){
   let data;return {async write(value){data=value},async close(){item.data=data},async abort(){}}
  }};
 }
 async *entries(){for(const [name,item] of this.items)yield [name,item.kind==="file"?await this.getFileHandle(name):item]}
 async removeEntry(name){if(!this.items.delete(name))throw missing()}
}
async function write(dir,name,value){
 const file=await dir.getFileHandle(name,{create:true}),out=await file.createWritable();
 await out.write(JSON.stringify(value));await out.close();
}
async function setup(){
 const root=new Directory(),owner="alice",cfg=CORE.repositories;
 await write(root,CORE.storage.manifest,{owner,schema:CORE.schema});
 const base=await root.getDirectoryHandle(cfg.directory,{create:true});
 async function add(parent,n){
  const dir=await parent.getDirectoryHandle(id(n),{create:true});
  await write(dir,cfg.manifest,{id:id(n),owner,schema:cfg.schema,name:"Repo "+n,description:"",icon:cfg.icons[0],createdAt:"1",updatedAt:"1"});
  return dir;
 }
 const a=await add(base,1);await add(await a.getDirectoryHandle(cfg.directory,{create:true}),3);await add(base,2);
 await initializePlacement(root,owner,{entries:[
  {id:id(1),parentId:null,storagePath:[id(1)],revision:0},
  {id:id(3),parentId:id(1),storagePath:[id(1),id(3)],revision:0},
  {id:id(2),parentId:null,storagePath:[id(2)],revision:0}
 ]});
 return {root,owner,base};
}
test("moved child resolves from its new parent and survives deletion of physical ancestor",async()=>{
 const {root,owner,base}=await setup();
 await moveRepositoriesByReference(root,owner,id(2),[id(3)]);
 const a=await childRepositoryScope(root,owner,id(1)),b=await childRepositoryScope(root,owner,id(2));
 assert.deepEqual((await listRepositories(a,owner,false)).map(r=>r.id),[]);
 assert.deepEqual((await listRepositories(b,owner,false)).map(r=>r.id),[id(3)]);
 await assert.rejects(workspaceDirectory(a,owner,id(3)));
 const original=await (await base.getDirectoryHandle(id(1))).getDirectoryHandle(CORE.repositories.directory);
 assert.equal(await workspaceDirectory(b,owner,id(3)),await original.getDirectoryHandle(id(3)));
 const result=await deleteRepositories(root,owner,[id(1)]);
 assert.equal(result.cleanup.length,1);
 assert.equal((await listRepositories(b,owner,false))[0].id,id(3));
 await deleteRepositories(b,owner,[id(3)]);
 assert.equal((await readPlacement(root,owner)).retired.length,0);
 await assert.rejects(base.getDirectoryHandle(id(1)),{name:"NotFoundError"});
});
test("create, edit and reorder use logical scopes after a move",async()=>{
 const {root,owner}=await setup();
 await moveRepositoriesByReference(root,owner,id(2),[id(1)]);
 const b=await childRepositoryScope(root,owner,id(2));
 const a=await childRepositoryScope(b,owner,id(1));
 const made=await createRepository(a,owner,{name:"New",description:"",icon:CORE.repositories.icons[0]});
 await updateRepository(a,owner,made.id,{name:"Edited",description:"",icon:CORE.repositories.icons[0],keepAvatar:true});
 const before=(await listRepositories(a,owner,false)).map(r=>r.id);
 await saveRepositoryOrder(a,owner,[...before].reverse(),before);
 const rows=await listRepositories(a,owner,false);
 assert.deepEqual(rows.map(r=>r.id),[...before].reverse());
 assert.equal(rows.find(r=>r.id===made.id).name,"Edited");
 await assert.rejects(listRepositories(a,"other",false));
});
test("legacy study Map moves by reference and keeps its original physical directory",async()=>{
 const root=new Directory(),owner="alice",cfg=CORE.repositories;
 await write(root,CORE.storage.manifest,{owner,schema:CORE.schema});
 const normal=await root.getDirectoryHandle(cfg.directory,{create:true});
 const study=await root.getDirectoryHandle("cluster-study",{create:true});
 const maps=await study.getDirectoryHandle(cfg.directory,{create:true});
 const destination=await normal.getDirectoryHandle(id(2),{create:true});
 const map=await maps.getDirectoryHandle(id(1),{create:true});
 for(const [d,n] of [[destination,2],[map,1]])await write(d,cfg.manifest,{id:id(n),owner,schema:cfg.schema,name:"Repo "+n,description:"",icon:cfg.icons[0],createdAt:"1",updatedAt:"1"});
 const {preflightPlacementMigration,initializeFromLegacyInventory}=await import("../repository-placement-migration.js");
 const inventory=await preflightPlacementMigration(root,owner);
 assert.equal(inventory.entries.find(e=>e.id===id(1)).storageOrigin,"study");
 await initializeFromLegacyInventory(root,owner,inventory,{confirmed:true});
 await moveRepositoriesByReference(root,owner,id(2),[id(1)]);
 const parent=await childRepositoryScope(root,owner,id(2));
 const rows=await listRepositories(parent,owner,false);assert.equal(rows[0].repositoryType,"Map");
 assert.equal(await workspaceDirectory(parent,owner,id(1)),map);
 assert.equal(await maps.getDirectoryHandle(id(1)),map);
 const scope=await childRepositoryScope(parent,owner,id(1));
 const child=await createRepository(scope,owner,{name:"Chat",icon:cfg.icons[0],description:""});
 assert.equal((await listRepositories(scope,owner,false))[0].id,child.id);
 assert.equal(await workspaceDirectory(scope,owner,child.id),await normal.getDirectoryHandle(child.id));
});

test("placement index is reused and CRUD reprojects cached metadata without rescanning unaffected repositories",async()=>{
 const {root,owner,base}=await setup();
 const {directoryPage,directoryReady,directoryNode,directoryIds}=await import("../table-directory-index.js?v="+CORE.version.replaceAll(".",""));
 const unaffected=await base.getDirectoryHandle(id(1)),cfg=CORE.repositories;
 assert.equal(await ensureTableDirectory(root,owner,{force:true}),true);
 const initial=await directoryPage(owner,"",0,10),reads=unaffected.reads.get(cfg.manifest);
 assert.equal(await ensureTableDirectory(root,owner),false);
 assert.equal(unaffected.reads.get(cfg.manifest),reads);
 await moveRepositoriesByReference(root,owner,id(2),[id(3)]);
 assert.equal(await directoryReady(owner),true);
 assert.equal(await ensureTableDirectory(root,owner),false);
 assert.equal(unaffected.reads.get(cfg.manifest),reads);
 assert.equal((await directoryPage(owner,id(1),0,10)).total,0);
 assert.equal((await directoryPage(owner,id(2),0,10)).rows[0].id,id(3));
 await assert.rejects(directoryIds(owner,"",initial.revision),/manageOrderChanged/);
 const b=await childRepositoryScope(root,owner,id(2));
 const made=await createRepository(b,owner,{name:"New",description:"",icon:cfg.icons[0]});
 assert.equal((await directoryPage(owner,id(2),0,10)).rows[0].id,made.id);
 await updateRepository(b,owner,made.id,{name:"Edited",description:"",icon:cfg.icons[0],keepAvatar:true});
 assert.equal((await directoryNode(owner,made.id)).name,"Edited");
 await saveRepositoryOrder(b,owner,[id(3),made.id],[made.id,id(3)]);
 assert.deepEqual((await directoryPage(owner,id(2),0,10)).rows.map(r=>r.id),[id(3),made.id]);
 const progress=[];await deleteRepositories(b,owner,[made.id],p=>progress.push(p));
 assert.equal(await directoryNode(owner,made.id),null);
 assert.equal((await directoryNode(owner,id(2))).childCount,1);
 assert.ok(progress.some(p=>p.stage==="manageDelete"&&p.done===p.total));
 assert.equal(await ensureTableDirectory(root,owner),false);
});
