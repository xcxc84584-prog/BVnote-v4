import test from "node:test";
import assert from "node:assert/strict";
import {IDBFactory} from "fake-indexeddb";
import {openProSelection} from "../linker/pro-selection.js";
import {openProStorage} from "../Plugins/Pro/storage.js";
import {bindRoot,prepareStorageSelection,rememberStorageSelection,savedStorageBinding} from "../storage.js";
import {writeStorageFile,readJsonFile} from "../storage-json.js";
import {proProgress} from "../linker/pro-ui.js";
test("Project storage binding uses Pro virtual root without a directory picker or persisting a handle",async()=>{
 const factory=new IDBFactory();globalThis.indexedDB=factory;
 const owner="test-project",workspace=crypto.randomUUID(),calls=[];
 const ctx=await openProSelection({owner,account:()=>({sub:owner,member:true}),credential:async()=>({token:"test-token"}),apiOrigin:"https://example.test",deviceId:crypto.randomUUID(),storeFactory:o=>openProStorage({...o,factory}),fetcher:async(url,opts)=>{
  const op=url.split("/").at(-1);calls.push(op);assert.equal(opts.headers.Authorization,"Bearer test-token");
  if(op==="init")return Response.json({workspace,features:{lookup:true}});
  if(op==="lookup")return Response.json({node:null});
  if(op==="list")return Response.json({nodes:[],cursor:null});
  throw Error("unexpected "+op)
 }});
 try{
  await bindRoot(ctx.root,owner,true,{persist:false});
  const descriptor=await prepareStorageSelection(ctx.root,owner,ctx.descriptor);
  assert.equal(ctx.root.name,"Pro Cloud Storage");assert.equal(descriptor.provider,"pro");
  const directory=await ctx.root.getDirectoryHandle("chat",{create:true});
  await writeStorageFile(directory,"message.json",JSON.stringify({text:"hello"}));
  assert.deepEqual(await readJsonFile(await directory.getFileHandle("message.json")),{text:"hello"});
  await rememberStorageSelection({},owner,{schema:1,provider:"cloud",owner,rootId:"prior-basic"});
  await rememberStorageSelection(ctx.root,owner,descriptor);
  const saved=await savedStorageBinding(owner);assert.equal(saved.root,null);assert.equal(saved.selection.provider,"pro");assert.equal(saved.basicSelection.rootId,"prior-basic");assert.equal(calls.includes("list"),false);assert.equal(calls.includes("push"),false);
 }finally{ctx.dispose();delete globalThis.indexedDB}
});
test("Pro progress is based on delivered counts, localized and never fabricates a percent",()=>{
 for(const locale of ["zh-TW","en","fr","ja","es","hi"]){
  const p=proProgress({state:"file_download",done:3,total:10},locale);assert.ok(p.label);assert.equal(p.determinate,true);assert.equal(p.done,3);
  assert.equal(proProgress({state:"connecting"},locale).determinate,false);
 }
});
