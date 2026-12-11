import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,mkdtempSync,writeFileSync,mkdirSync,rmSync,readdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,dirname} from "node:path";
import {execFileSync,spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {CORE} from "../linkcore.js";
import {buildSetup,managedModulePaths} from "../local-ps-setup.js";
import {localPSWords} from "../local-ps-language.js";
const C=CORE.agentAPI.localPS,read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const template=read(C.template),runtime=read(C.runtime),modules=Object.fromEntries(managedModulePaths.map(p=>[p,read(p)]));
const digest=b=>createHash("sha256").update(b).digest("hex");
const decode=s=>Buffer.from(s,"base64");
const manifest=template.match(/\$moduleNames = @\(([^)]+)\)/)[1].match(/'[^']+'/g).map(s=>s.slice(1,-1));
const probe=template.match(/--input-type=module -e "([^"]+)" @moduleNames 'agent\.mjs'/)[1];
test("all CORE domains are packaged and installer allowlist matches builder",()=>{
 assert.deepEqual(manifest,[...managedModulePaths,"package.json"]);
 assert.equal(new Set(manifest).size,manifest.length);
 for(const f of readdirSync(new URL("../core/",import.meta.url)))if(f.endsWith(".js"))assert.ok(manifest.includes("core/"+f),f);
 assert.ok(template.indexOf("agent_module_preflight_failed")<template.indexOf("$knownFiles += $moduleNames"));
 const size=[template,runtime,...Object.values(modules)].reduce((sum,s)=>sum+Buffer.byteLength(s),0);
 assert.ok(size<=C.maxDownloadBytes,"browser download budget exceeded: "+size);
});
for(const format of C.formats)test("actual "+format+" bundle imports in isolated install layout, and fails on missing features",async()=>{
 const output=await buildSetup({format,locale:"zh-TW",text:localPSWords("zh-TW"),template,runtime,modules});
 const ps=format==="cmd"?decode(output.match(/::PAYLOAD ([A-Za-z0-9+/=]+)/)[1]).toString("utf8"):output;
 const entries=JSON.parse(decode(ps.match(/\$moduleJson = .*FromBase64String\('([^']+)'\)/)[1]).toString("utf8"));
 const agent=decode(ps.match(/\$runtime = .*FromBase64String\('([^']+)'\)/)[1]);
 const dir=mkdtempSync(join(tmpdir(),"cluster-agent-bundle-"));
 try{
  assert.deepEqual(entries.map(e=>e.path),manifest);
  for(const entry of entries){const data=decode(entry.data);assert.equal(digest(data),entry.sha256);const path=join(dir,entry.path);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,data)}
  writeFileSync(join(dir,"agent.mjs"),agent);
  const args=["--input-type=module","-e",probe,...manifest,"agent.mjs"];
  execFileSync(process.execPath,args,{cwd:dir,timeout:15000});
  rmSync(join(dir,"core/features.js"));
  const broken=spawnSync(process.execPath,args,{cwd:dir,timeout:15000,encoding:"utf8"});
  assert.notEqual(broken.status,0);assert.match(broken.stderr,/ERR_MODULE_NOT_FOUND/);assert.match(broken.stderr,/features\.js/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test("builder rejects a missing required module rather than generating a broken installer",async()=>{
 const missing={...modules};delete missing["core/features.js"];
 await assert.rejects(buildSetup({format:"cmd",locale:"zh-TW",text:localPSWords("zh-TW"),template,runtime,modules:missing}),/missing_module/);
});
