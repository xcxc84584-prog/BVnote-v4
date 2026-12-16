import test from "node:test";
import assert from "node:assert/strict";
import {CORE} from "../../linkcore.js";
import {handleRepositoryStorage} from "../repository-storage.js";
const C=CORE.storageProvider.cloud,D=CORE.agentStorage;
const owner={role:"user",sub:"owner"};
const files={root:{id:"root",mimeType:D.folderMime},sub:{id:"sub",mimeType:D.folderMime,parents:["root"]},file:{id:"file",mimeType:"application/octet-stream",parents:["root"],version:"2"}};
const sql=async(strings)=>strings.join("").includes("transfer_cloud_next_at")?[{wait_ms:0}]:[{folder_id:"root",folder_name:C.directory}];
const request=(op,b)=>new Request("https://example.test"+C.basePath+"/"+op,{method:"POST",body:JSON.stringify(b)});
let writes=0;
const fetcher=async(url,opts)=>{const u=new URL(url);if(opts?.method==="PATCH"){writes++;return Response.json({id:u.pathname.split("/").at(-1)})}if(u.searchParams.has("q"))return Response.json({files:[{id:"child"}]});return Response.json(files[u.pathname.split("/").at(-1)])};
const invoke=(op,b,c=owner,db=sql)=>handleRepositoryStorage(request(op,b),{},db,c,{fetcher,refresh:async()=>"test"});
test("owner route rejects Agent tokens and unbound users",async()=>{assert.equal((await invoke("status",{}, {role:"agent_storage",sub:"owner"},async()=>{throw Error("unexpected DB")})).status,401);assert.equal((await invoke("status",{},owner,async()=>[])).status,409);assert.equal((await invoke("status",{})).status,200)});
test("owner directory trash requires confirmation and recursion when nonempty",async()=>{assert.equal((await invoke("trash",{id:"root",confirm:true,recursive:true})).status,403);assert.equal((await invoke("trash",{id:"sub",confirm:true})).status,409);assert.equal((await invoke("trash",{id:"sub",confirm:true,recursive:true})).status,200)});
test("stale writes and duplicate creates are rejected before mutation",async()=>{const prior=writes;assert.equal((await invoke("write",{id:"file",version:"1",content:""})).status,409);assert.equal((await invoke("mkdir",{name:"existing"})).status,409);assert.equal(writes,prior)});

test("owner read verifies bytes by provider checksum despite metadata-only version advance",async()=>{const bytes=new TextEncoder().encode("hello"),digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");let version=0;const fetcher=async url=>{const u=new URL(url),id=u.pathname.split("/").at(-1);if(u.searchParams.get("alt")==="media")return new Response(bytes);if(id==="file")return Response.json({...files.file,name:"test.txt",size:"5",version:String(++version),sha256Checksum:digest});return Response.json(files[id])};const r=await handleRepositoryStorage(request("read",{id:"file"}),{},sql,owner,{fetcher,refresh:async()=>"test"});assert.equal(r.status,200);const data=await r.json();assert.equal(data.file.version,"2");assert.equal(data.integrity.digest,digest)});
test("owner read rejects incorrect checksum even with identical version",async()=>{const fetcher=async url=>{const u=new URL(url),id=u.pathname.split("/").at(-1);if(u.searchParams.get("alt")==="media")return new Response("wrong");if(id==="file")return Response.json({...files.file,name:"test.txt",size:"5",sha256Checksum:"0".repeat(64)});return Response.json(files[id])};const r=await handleRepositoryStorage(request("read",{id:"file"}),{},sql,owner,{fetcher,refresh:async()=>"test"});assert.equal(r.status,409)});

test("owner-only repository reparent keeps provider identity, rejects cycles and safely repeats",async()=>{
 const repo="repo_11111111-1111-4111-8111-111111111111",target="repo_22222222-2222-4222-8222-222222222222";
 const folder=(id,name,parents)=>({id,name,mimeType:D.folderMime,parents});
 const rows={root:folder("root","root",[]),from:folder("from","repositories",["root"]),moving:folder("moving",repo,["from"]),parent:folder("parent",target,["from"]),to:folder("to","repositories",["parent"]),cycle:folder("cycle","repositories",["moving"]),outside:folder("outside","repositories",["foreign"]),foreign:folder("foreign","foreign",[])};
 let mutations=0;
 const provider=async(url,opts)=>{const u=new URL(url),id=u.pathname.split("/").at(-1);if(u.searchParams.has("q"))return Response.json({files:[]});if(opts?.method==="PATCH"){mutations++;assert.equal(u.searchParams.get("removeParents"),"from");rows[id].parents=[u.searchParams.get("addParents")]}return Response.json(rows[id])};
 const call=(to,c=owner)=>handleRepositoryStorage(request("move_repository",{id:"moving",from:"from",to,name:repo}),{},sql,c,{fetcher:provider,refresh:async()=>"test"});
 assert.equal((await call("cycle")).status,409);assert.equal((await call("outside")).status,403);assert.equal((await call("to",{role:"plugin_mcp",sub:"owner"})).status,401);assert.equal(mutations,0);
 assert.equal((await call("to")).status,200);assert.deepEqual(rows.moving.parents,["to"]);assert.equal((await call("to")).status,200);assert.equal(mutations,1);
});
