import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,sep} from "node:path";
import {chromium} from "playwright";
const root=fileURLToPath(new URL("../",import.meta.url));
const server=createServer(async(req,res)=>{try{const pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);if(pathname==="/fixture"){res.writeHead(200,{"Content-Type":"text/html"});res.end("<!doctype html><title>Archive smoke</title>");return}const path=resolve(root,"."+pathname);if(!path.startsWith(root.endsWith(sep)?root:root+sep))throw Error("invalid");res.writeHead(200,{"Content-Type":"text/javascript"});res.end(await readFile(path))}catch{res.end()}});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));let browser;
try{
 browser=await chromium.launch({headless:true});const page=await browser.newPage();await page.goto("http://127.0.0.1:"+server.address().port+"/fixture");
 const result=await page.evaluate(async()=>{
  const {CORE}=await import("/linkcore.js");
  const {exportStorageZip,validateStorageZip,importStorageZip}=await import("/repository-storage-zip.js");
  const root=await navigator.storage.getDirectory(),owner="browser-test";
  async function put(dir,name,data){const f=await dir.getFileHandle(name,{create:true}),w=await f.createWritable();await w.write(data);await w.close()}
  async function create(name){const dir=await root.getDirectoryHandle(name,{create:true});await put(dir,CORE.storage.manifest,JSON.stringify({owner,schema:CORE.schema}));return dir}
  const source=await create("source"),target=await create("target"),base=await source.getDirectoryHandle(CORE.repositories.directory,{create:true}),old=await target.getDirectoryHandle(CORE.repositories.directory,{create:true});
  const nested=await base.getDirectoryHandle("nested",{create:true}),size=CORE.storage.archive.writeChunkBytes*2+17;
  await put(nested,"中文.bin",new Uint8Array(size).fill(73));await put(nested,"empty.txt","");await put(old,"old.txt","original");
  const zip=await exportStorageZip(source,owner),rows=await validateStorageZip(zip,owner),controller=new AbortController();let cancelled=false;
  try{await importStorageZip(target,owner,rows,{signal:controller.signal,progress:(_d,_t,p)=>{if(p.phase==="stage"&&p.bytes>0)controller.abort()}})}catch(e){cancelled=controller.signal.aborted}
  const original=await (await (await old.getFileHandle("old.txt")).getFile()).text();
  await importStorageZip(target,owner,rows);
  const restored=await (await target.getDirectoryHandle(CORE.repositories.directory)).getDirectoryHandle("nested"),file=await (await restored.getFileHandle("中文.bin")).getFile(),bytes=new Uint8Array(await file.arrayBuffer());
  return {cancelled,original,size:file.size,expected:size,content:bytes.every(x=>x===73),empty:(await (await restored.getFileHandle("empty.txt")).getFile()).size,path:target.name};
 });
 assert.equal(result.cancelled,true);assert.equal(result.original,"original");assert.equal(result.size,result.expected);assert.equal(result.content,true);assert.equal(result.empty,0);assert.equal(result.path,"target");console.log("Native Chromium OPFS staging and cancellation passed");
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
