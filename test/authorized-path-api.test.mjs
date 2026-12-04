import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile,readFile,link,realpath} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {createAuthorizedPathAPI} from "../tools/authorized-path-api.mjs";
const windows=process.platform==="win32";
const rule=(p,mask=13,extra={})=>({path:p,mask,mode:"auto",enabled:true,expiresAt:null,...extra});
test("explicit policy required",()=>assert.throws(()=>createAuthorizedPathAPI(),{code:"policy_required"}));
test("generic filesystem is Windows only",{skip:windows},async()=>{
 const api=createAuthorizedPathAPI({loadPolicy:async()=>({enabled:true,rules:[rule("ALL")]})});
 await assert.rejects(api.call("fs_stat",{path:"C:\\test"}),{code:"windows_required"});
});
test("Windows CRUD, binary roundtrip, versions, revocation and protected path",{skip:!windows},async()=>{
 const root=await realpath(await mkdtemp(path.join(await realpath(tmpdir()),"cluster-crud-")));
 try{
 const file=path.join(root,"test.pdf"),policyPath=path.join(root,"policy.json");
 await writeFile(policyPath,"{}");
 let policy={enabled:true,rules:[rule(root)]};
 const api=createAuthorizedPathAPI({loadPolicy:async()=>policy,protectedPaths:[policyPath]});
 const a=await api.call("fs_create",{path:file,encoding:"base64",content:"AAEC/w=="});
 assert.equal(a.size,4);
 const b=await api.call("fs_read",{path:file});
 assert.equal(b.content,"AAEC/w==");
 await assert.rejects(api.call("fs_write",{path:file,version:"stale",content:"new"}),{code:"file_conflict"});
 const c=await api.call("fs_write",{path:file,version:b.version,content:"abc"});
 assert.equal(await readFile(file,"utf8"),"abc");
 await assert.rejects(api.call("fs_write",{path:policyPath,version:"x",content:"{}"}),{code:"protected_path"});
 policy={enabled:false,rules:policy.rules};
 await assert.rejects(api.call("fs_read",{path:file}),{code:"file_permission_denied"});
 policy={enabled:true,rules:[rule("ALL"),rule(root,0,{deleted:true})]};
 await assert.rejects(api.call("fs_read",{path:file}),{code:"file_permission_denied"});
 policy={enabled:true,rules:[rule(root,13,{mode:"allow"})]};
 await assert.rejects(api.call("fs_read",{path:file}),{code:"approval_required"});
 policy={enabled:true,rules:[rule(root)]};
 await assert.rejects(api.call("fs_delete",{path:file,confirm:false,version:c.version}),{code:"confirmation_or_version_required"});
 assert.equal((await api.call("fs_delete",{path:file,confirm:true,version:c.version})).deleted,true);
 }finally{await rm(root,{recursive:true,force:true})}
});
