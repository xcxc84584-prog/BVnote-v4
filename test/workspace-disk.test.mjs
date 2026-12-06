import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile,readFile,realpath,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {createAuthorizedPathAPI} from "../tools/authorized-path-api.mjs";
import {CORE} from "../linkcore.js";
const W=CORE.agentAPI.workspaceUI;
test("Windows workspace patch preserves bytes outside the range, versions and exclusive copy/move", {skip:process.platform!=="win32"},async()=>{
 const root=await realpath(await mkdtemp(path.join(await realpath(tmpdir()),"cluster-workspace-")));
 let policy={enabled:true,rules:[{path:root,mask:15,mode:"auto",enabled:true,expiresAt:null}]};
 const api=createAuthorizedPathAPI({loadPolicy:async()=>policy});
 try{const file=path.join(root,"a.txt"),copy=path.join(root,"b.txt"),moved=path.join(root,"c.txt");
 const prefix="A".repeat(W.editBytes),suffix="Z".repeat(W.editBytes);await writeFile(file,prefix+"hello"+suffix);
 const a=await api.call("fs_stat",{path:file});const b=await api.patch({path:file,version:a.version,offset:prefix.length,length:5,content:Buffer.from("你好").toString("base64")});
 assert.equal(await readFile(file,"utf8"),prefix+"你好"+suffix);assert.notEqual(b.version,a.version);
 await assert.rejects(api.patch({path:file,version:a.version,offset:0,length:1,content:"Yg=="}),/file_conflict/);
 const c=await api.transfer("workspace.copy",{path:file,destination:copy,version:b.version});
 assert.equal(await readFile(copy,"utf8"),prefix+"你好"+suffix);await assert.rejects(api.transfer("workspace.copy",{path:file,destination:copy,version:b.version}));
 const d=await api.transfer("workspace.move",{path:copy,destination:moved,version:c.version});assert.equal(d.path,moved);await assert.rejects(readFile(copy));assert.equal(await readFile(moved,"utf8"),prefix+"你好"+suffix);
 const folder=path.join(root,"folder"),folderCopy=path.join(root,"folder-copy");await mkdir(folder);await writeFile(path.join(folder,"nested.txt"),"nested");const f=await api.call("fs_stat",{path:folder});await api.transfer("workspace.copy",{path:folder,destination:folderCopy,version:f.version});assert.equal(await readFile(path.join(folderCopy,"nested.txt"),"utf8"),"nested");
 policy={enabled:false,rules:policy.rules};await assert.rejects(api.patch({path:file,version:b.version,offset:0,length:1,content:"Yg=="}),/file_permission_denied/);
 }finally{await api.close();await rm(root,{recursive:true,force:true})}
});

test("Windows full grant traverses nested ordinary folders and reads/writes child files, but honors revocation", {skip:process.platform!=="win32"},async()=>{
 const root=await realpath(await mkdtemp(path.join(await realpath(tmpdir()),"cluster-nested-")));let policy={enabled:true,rules:[{path:"ALL",mask:15,mode:"auto",enabled:true,expiresAt:null}]};const api=createAuthorizedPathAPI({loadPolicy:async()=>policy});
 try{const a=path.join(root,"子資料夾"),b=path.join(a,"source files"),file=path.join(b,"main.js");await mkdir(b,{recursive:true});await writeFile(file,"const n=1;");
 assert.ok((await api.call("fs_list",{path:root})).items.some(e=>e.name==="子資料夾"));assert.ok((await api.call("fs_list",{path:a})).items.some(e=>e.name==="source files"));assert.ok((await api.call("fs_list",{path:b})).items.some(e=>e.name==="main.js"));
 const meta=await api.call("fs_stat",{path:file}),data=await api.call("fs_read",{path:file,offset:0,length:W.chunkBytes,encoding:"base64"});assert.equal(data.version,meta.version);assert.equal(Buffer.from(data.content,"base64").toString(),"const n=1;");
 await api.call("fs_write",{path:file,version:meta.version,content:"const n=2;"});assert.equal(await readFile(file,"utf8"),"const n=2;");
 policy.rules.push({path:a,mask:0,mode:"auto",enabled:false,expiresAt:null});await assert.rejects(api.call("fs_read",{path:file}),/file_permission_denied/);
 }finally{await api.close();await rm(root,{recursive:true,force:true})}
});
