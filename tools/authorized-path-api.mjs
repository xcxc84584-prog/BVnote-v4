import {lstat,realpath,open,readdir,unlink,mkdir,rmdir,rename,link,copyFile} from "node:fs/promises";
import {constants} from "node:fs";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import path from "node:path";
import {randomUUID,createHash} from "node:crypto";
import {createRagSource,callRag,isRagText} from "../agent-rag.js";
import {PATH_AGENT,TRANSFER_PROFILE as P} from "../remote-agent-protocol.js";
import {createReadWriteQueue} from "../agent-toolbox.js";
import {CORE} from "../linkcore.js";
import {normalizePath,previewPermission,ruleExpired} from "../agent-permission-policy.js";
import {createPathUploads} from "./path-upload.mjs";
const C=CORE.agentAPI;
const deny=code=>Object.assign(Error(code),{code});
// FAT/exFAT may not support hard links. A same-volume .NET File.Move is exclusive,
// unlike Node rename on Windows; never fall back on an existing destination.
export async function publishNewFile(source,destination,{revalidate=async()=>{},linkFile=link,unlinkFile=unlink,moveFile=async(src,dst)=>{
 const ps=path.win32.join(process.env.SystemRoot||"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
 await promisify(execFile)(ps,["-NoProfile","-NonInteractive","-Command","$ErrorActionPreference='Stop'; [IO.File]::Move($env:CLUSTER_WS_SRC,$env:CLUSTER_WS_DST)"],{windowsHide:true,timeout:C.permissionPolicy.timeoutMs,env:{...process.env,CLUSTER_WS_SRC:src,CLUSTER_WS_DST:dst}});
}}={}){
 await revalidate();
 try{await linkFile(source,destination)}catch(e){if(!["EPERM","EOPNOTSUPP","ENOTSUP","ENOSYS","EXDEV","UNKNOWN"].includes(e.code))throw e;await revalidate();await moveFile(source,destination);return}
 await unlinkFile(source);
}
const str={type:"string"},int={type:"integer"},bool={type:"boolean"};
const uploadSpecs={fs_upload_start:{path:str,total:int,sha256:str,version:str},fs_upload_status:{session:str},fs_upload_chunk:{session:str,offset:int,content:str,sha256:str},fs_upload_finish:{session:str},fs_upload_abort:{session:str}};
const specs={
 fs_list:[8,{path:str,offset:int},["path"]],
 fs_stat:[8,{path:str},["path"]],
 fs_read:[8,{path:str,offset:int,length:int,encoding:{enum:["utf8","base64"],type:"string"}},["path"]],
 fs_create:[4,{path:str,content:str,encoding:{enum:["utf8","base64"],type:"string"}},["path","content"]],
 fs_write:[4,{path:str,content:str,encoding:{enum:["utf8","base64"],type:"string"},version:str},["path","content","version"]],
 fs_mkdir:[4,{path:str},["path"]],
 fs_delete:[1,{path:str,confirm:bool,version:str},["path","confirm","version"]]
};
const version=s=>createHash("sha256").update([s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(":")).digest("hex");
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
const stat=p=>lstat(p,{bigint:true});
const metadata=(p,s)=>({path:p,kind:s.isDirectory()?"directory":"file",size:Number(s.size),version:version(s),modifiedTime:new Date(Number(s.mtimeMs)).toISOString()});
export function createAuthorizedPathAPI({loadPolicy,approve=async()=>false,record=()=>{},protectedPaths=[],envStore=null,platform=process.platform,transferPolicy=null,uploadStorageDir=null}={}){
 if(typeof loadPolicy!=="function")throw deny("policy_required");
 const tools=Object.entries(specs).map(([name,[mask,properties,required]])=>({name,description:"Local authorized filesystem: "+name,inputSchema:{type:"object",properties,required,additionalProperties:false},annotations:{readOnlyHint:mask===8,destructiveHint:["fs_write","fs_delete"].includes(name)}}));
 const uploadTools=Object.entries(uploadSpecs).map(([name,properties])=>({name,description:"Staged local file upload: "+name,inputSchema:{type:"object",properties,required:Object.keys(properties).filter(k=>k!=="version"),additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:name==="fs_upload_finish"}}));
 async function snapshot(p,v,previous){
 const target=normalizePath(p);if(target==="ALL"||target===path.win32.parse(target).root)throw deny("invalid_path");
 if(protectedPaths.some(p=>{const k=target.toLowerCase(),v=normalizePath(p).toLowerCase();return k===v||k.startsWith(v+"\\")||v.startsWith(k+"\\")}))throw deny("protected_path");
 const policy=await loadPolicy(),d=previewPermission(policy,[{path:target,mask:4}]);
 if(d.decision==="deny")throw deny("file_permission_denied");
 const signature=JSON.stringify(policy.rules.find(r=>r.path===d.decisions[0].rule));
 if(previous&&previous.signature!==signature)throw deny("policy_changed");
 if(!previous&&d.decision==="allow"&&!await approve({trace:randomUUID(),operation:"fs_upload_start",path:target,mask:4}))throw deny("approval_required");
 const current=await loadPolicy(),again=previewPermission(current,[{path:target,mask:4}]);
 if(again.decision==="deny"||JSON.stringify(current.rules.find(r=>r.path===again.decisions[0].rule))!==signature)throw deny("policy_changed");
 const parent=path.win32.dirname(target),root=path.win32.parse(parent).root;
 let dir=root;const ancestors=[];for(const part of ["",...parent.slice(root.length).split("\\").filter(Boolean)]){if(part)dir=path.win32.join(dir,part);const st=await stat(dir);if(!st.isDirectory()||st.isSymbolicLink()||(await realpath(dir)).toLowerCase()!==dir.toLowerCase())throw deny("unsafe_path");ancestors.push([dir,String(st.dev),String(st.ino)])}
 let st=null;try{st=await stat(target)}catch(e){if(e.code!=="ENOENT")throw e}
 if(st&&(!st.isFile()||st.isSymbolicLink()||st.nlink!==1n||(await realpath(target)).toLowerCase()!==target.toLowerCase()))throw deny("unsafe_path");
 if(st?v!==version(st):v!==undefined)throw deny("file_conflict");
 if(previous&&JSON.stringify(previous.ancestors)!==JSON.stringify(ancestors))throw deny("file_changed");
 return {path:target,version:v,signature,ancestors};
 }
 const uploads=createPathUploads({record,transferPolicy,storageDir:uploadStorageDir,authorize:snapshot,commit:async(target,source,total,sha256,guard=()=>{})=>{guard();
 const tmp=path.win32.join(path.win32.dirname(target.path),".cluster-"+randomUUID()+".tmp");
 const checkTemp=async()=>{guard();await snapshot(target.path,target.version,target);if(previewPermission(await loadPolicy(),[{path:tmp,mask:4}]).decision!=="auto")throw deny("staging_path_not_authorized")};
 await checkTemp();const h=await open(tmp,"wx",0o600);let published=false;
 try{const data=Buffer.alloc(C.chunkBytes),hash=createHash("sha256");let offset=0;while(offset<total){await checkTemp();const n=(await source.read(data,0,Math.min(data.length,total-offset),offset)).bytesRead;if(!n)throw deny("incomplete_upload");hash.update(data.subarray(0,n));let w=0;while(w<n){const k=(await h.write(data,w,n-w,offset+w)).bytesWritten;if(!k)throw deny("write_failed");w+=k}offset+=n}if(hash.digest("hex")!==sha256)throw deny("checksum_mismatch");await h.sync();const identity=await h.stat({bigint:true});await h.close();
 await checkTemp();guard();if(!same(identity,await stat(tmp))||(await realpath(tmp)).toLowerCase()!==tmp.toLowerCase())throw deny("file_changed");
 if(target.version===undefined){await publishNewFile(tmp,target.path,{revalidate:async()=>{await checkTemp();guard();if(!same(identity,await stat(tmp))||(await realpath(tmp)).toLowerCase()!==tmp.toLowerCase())throw deny("file_changed")}})}else await rename(tmp,target.path);published=true;return metadata(target.path,await stat(target.path));
 }finally{await h.close().catch(()=>{});if(!published)await unlink(tmp).catch(()=>{})}
 }});
 const queue=createReadWriteQueue(P.parallel),envAliases=new Map();
 try{const saved=envStore?.load();if(Array.isArray(saved)){for(const pair of saved.slice(0,128)){if(!Array.isArray(pair)||typeof pair[0]!=="string"||pair[0].length>256||!Array.isArray(pair[1]))continue;const entries=new Map();for(const row of pair[1].slice(0,64)){try{if(!Array.isArray(row)||typeof row[0]!=="string"||row[0].length>512)continue;const p=normalizePath(row[1]);if(p==="ALL"||row[0]!==p&&!/^[A-Za-z_][A-Za-z0-9_]*$/.test(row[0]))continue;entries.set(row[0],p)}catch{}}if(entries.size)envAliases.set(pair[0],entries)}}}catch{record({event:"ctl_environment_load",ok:false})}
 const saveAliases=()=>{if(envStore&&envStore.save([...envAliases].map(([actor,entries])=>[actor,[...entries]]))===false)throw deny("environment_persist_failed")};
 async function call(name,args={},checkScope=()=>{},actor="local"){
 checkScope();
 if(name.startsWith("fs_rag_")&&Object.hasOwn(PATH_AGENT.schemas,name)){
  const schema=PATH_AGENT.schemas[name];if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).some(k=>!Object.hasOwn(schema,k)||(schema[k].type==="integer"?!Number.isSafeInteger(args[k]):typeof args[k]!==schema[k].type))||PATH_AGENT.required[name].some(k=>!Object.hasOwn(args,k)))throw deny("invalid_arguments");
  const target=normalizePath(args.path),operation=name.slice(3);const guard=()=>checkScope();
  const sourceFor=async p=>{const m=await call("fs_stat",{path:p},guard);if(m.kind!=="file"||!isRagText({name:p})||m.size>C.ai.ragMaxFileBytes)throw deny("unsupported_attachment");return createRagSource({size:m.size,version:m.version,guard,read:async(offset,length)=>{const v=await call("fs_read",{path:p,offset,length,encoding:"base64"},guard);return {size:v.size,version:v.version,bytes:Buffer.from(v.content,"base64")}}})};
  const m=await call("fs_stat",{path:target},guard);
  if(m.kind==="file")return {path:target,...await callRag(operation,await sourceFor(target),args)};
  if(operation!=="rag_search")throw deny("not_file");
  if(!args.query.trim()||args.query.length>C.ai.searchChars)throw deny("invalid_query");
  if(args.version!==undefined)throw deny("invalid_arguments");
  const offset=args.offset??0,limit=args.limit??C.ai.ragTopK;if(offset<0||offset>C.ai.scanMax||limit<1||limit>C.ai.ragTopK)throw deny("invalid_range");
  const dirs=[target],seen=new Set(),hits=[];let discovered=0,scanned=0,visits=0,partial=false,skipped=0,bytes=0,more=false;
  while(dirs.length&&visits<C.ai.scanMax&&scanned<16&&bytes<C.ai.ragScanBytes*4){
   guard();const dir=dirs.shift();if(seen.has(dir.toLowerCase()))continue;seen.add(dir.toLowerCase());let pageOffset=0;
   do{let page;try{page=await call("fs_list",{path:dir,offset:pageOffset},guard)}catch{skipped++;partial=true;break}
    for(const entry of page.items){guard();if(++visits>C.ai.scanMax){more=true;break}const child=path.win32.join(dir,entry.name);if(entry.kind==="directory"){dirs.push(child);continue}if(!isRagText({name:child}))continue;if(discovered++<offset)continue;if(scanned>=16||bytes>=C.ai.ragScanBytes*4){more=true;break}scanned++;try{const result=await callRag("rag_search",await sourceFor(child),{query:args.query,limit});bytes+=result.scannedEnd;for(const hit of result.hits)hits.push({path:child,...hit,version:result.version});if(!result.complete)partial=true}catch{skipped++;partial=true}}
    if(scanned>=16||visits>=C.ai.scanMax||bytes>=C.ai.ragScanBytes*4){more=true;break}pageOffset=page.next;
   }while(pageOffset!==null)
  }
  guard();if(dirs.length)more=true;hits.sort((a,b)=>b.score-a.score);return {path:target,method:"bm25_per_file",hits:hits.slice(0,limit),scannedFiles:scanned,scannedBytes:bytes,skipped,complete:!partial&&!more,next:more&&scanned?offset+scanned:null,note:"Directory scans are bounded; use file-level byte offsets for incomplete files. Scores are per file."}
 }
 if(name==="env_add"||name==="env_remove"){
  if(typeof actor!=="string"||actor.length>256||!args||typeof args!=="object"||Array.isArray(args))throw deny("invalid_arguments");
  let entries=envAliases.get(actor);if(!entries){if(envAliases.size>=128)throw deny("environment_registry_full");entries=new Map();envAliases.set(actor,entries)}
  if(name==="env_remove"){if(Object.keys(args).length!==1||typeof args.alias!=="string")throw deny("invalid_arguments");const key=entries.has(args.alias)?args.alias:args.alias.replaceAll("/","\\");const old=entries.get(key),removed=entries.delete(key);try{if(removed)saveAliases()}catch(e){entries.set(key,old);throw e}return {removed}}
  if(Object.keys(args).some(k=>!["path","alias"].includes(k))||typeof args.path!=="string"||args.alias!==undefined&&(typeof args.alias!=="string"||!/^[A-Za-z_][A-Za-z0-9_]*$/.test(args.alias)||["all","chat","workspace"].includes(args.alias)))throw deny("invalid_arguments");
  const p=normalizePath(args.path);if(p==="ALL")throw deny("invalid_path");
  if(protectedPaths.some(x=>{const q=normalizePath(x).toLowerCase(),k=p.toLowerCase();return k===q||k.startsWith(q+"\\")}))throw deny("protected_path");
  const policy=await loadPolicy();let mask=0;for(const bit of [8,4,2,1])if(previewPermission(policy,[{path:p,mask:bit}]).decision!=="deny")mask|=bit;if(!mask)throw deny("environment_not_authorized");
  const st=await stat(p);if(st.isSymbolicLink()||(!st.isDirectory()&&!st.isFile())||(await realpath(p)).toLowerCase()!==p.toLowerCase())throw deny("unsafe_path");
  checkScope();const latest=await loadPolicy();mask=0;for(const bit of [8,4,2,1])if(previewPermission(latest,[{path:p,mask:bit}]).decision!=="deny")mask|=bit;if(!mask)throw deny("environment_not_authorized");
  const alias=args.alias??p;if(!entries.has(alias)&&entries.size>=64)throw deny("environment_registry_full");if(entries.has(alias)&&entries.get(alias)!==p)throw deny("environment_alias_conflict");
  entries.set(alias,p);try{saveAliases()}catch(e){entries.delete(alias);throw e}record({event:"ctl_environment_registered",ok:true});return {path:p,alias,mask,registered:true};
 }
 if(name==="env_list"){
  if(!args||Object.keys(args).length)throw deny("invalid_arguments");
  const policy=await loadPolicy();if(!policy.enabled)return {environments:[]};
  const aliases=envAliases.get(actor)??new Map(),candidates=[...policy.rules.filter(r=>r.enabled&&!r.deleted&&!ruleExpired(r)&&r.mask).flatMap(r=>r.path==="ALL"?Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ",c=>c+":\\"): [r.path]),...aliases.values()],environments=[];
  for(const p of new Set(candidates)){checkScope();try{const path=normalizePath(p);if(protectedPaths.some(x=>{const q=normalizePath(x).toLowerCase(),k=path.toLowerCase();return k===q||k.startsWith(q+"\\")}))continue;const latest=await loadPolicy();let mask=0;for(const bit of [8,4,2,1])if(previewPermission(latest,[{path,mask:bit}]).decision!=="deny")mask|=bit;if(!mask)continue;const st=await stat(path);if(st.isSymbolicLink()||(!st.isDirectory()&&!st.isFile())||path.toLowerCase()!==(await realpath(path)).toLowerCase())continue;checkScope();environments.push({path,mask,kind:st.isDirectory()?"directory":"file",aliases:[...aliases].filter(([,p])=>p.toLowerCase()===path.toLowerCase()).map(([a])=>a)})}catch(e){checkScope()}}
  checkScope();record({event:"ctl_environment_list",ok:true,count:environments.length});return {environments};
 }
 if(Object.hasOwn(uploadSpecs,name)){if(process.platform!=="win32")throw deny("windows_required");const props=uploadSpecs[name];if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(props).some(k=>k!=="version"&&!Object.hasOwn(args,k))||Object.keys(args).some(k=>!Object.hasOwn(props,k)||(props[k].type==="integer"?!Number.isSafeInteger(args[k]):typeof args[k]!==props[k].type)))throw deny("invalid_arguments");return queue.run(false,()=>uploads.call(name.slice("fs_upload_".length),args,{actor,guard:checkScope}))}
 const run=async()=>{
 checkScope();
 const start=performance.now(),trace=randomUUID();let ok=false,bytes=0;
 try{
 if(platform!=="win32"||process.platform!=="win32")throw deny("windows_required");
 if(!Object.hasOwn(specs,name)||!args||typeof args!=="object"||Array.isArray(args))throw deny("invalid_operation");
 const [mask,props,required]=specs[name];
 if(required.some(k=>!Object.hasOwn(args,k))||Object.keys(args).some(k=>!Object.hasOwn(props,k)||(props[k].type==="integer"?!Number.isSafeInteger(args[k]):typeof args[k]!==props[k].type)||props[k].enum&&!props[k].enum.includes(args[k])))throw deny("invalid_arguments");
 const target=normalizePath(args.path);
 if(protectedPaths.some(p=>{const k=target.toLowerCase(),v=normalizePath(p).toLowerCase();return k===v||k.startsWith(v+"\\")||v.startsWith(k+(k.endsWith("\\")?"":"\\"))&&mask!==8}))throw deny("protected_path");
 if(target==="ALL")throw deny("invalid_path");
 let approvedRule=null;
 async function authorize(){
 checkScope();const p=await loadPolicy();const result=previewPermission(p,[{path:target,mask}]);const decision=result.decision;const rule=JSON.stringify(p.rules.find(r=>r.path===result.decisions[0].rule));
 if(decision==="deny")throw deny("file_permission_denied");
 if(decision==="allow"&&approvedRule!==rule){if(!await approve({trace,operation:name,path:target,mask}))throw deny("approval_required");approvedRule=rule;const latest=await loadPolicy(),again=previewPermission(latest,[{path:target,mask}]);if(again.decision==="deny"||JSON.stringify(latest.rules.find(r=>r.path===again.decisions[0].rule))!==rule)throw deny("policy_changed")}
 checkScope();
 }
 await authorize();
 const root=path.win32.parse(target).root;
 const parts=target.slice(root.length).split("\\").filter(Boolean);
 const mutation=mask!==8;
 if(mutation&&!parts.length)throw deny("root_protected");
 // Reject junctions, aliases, devices and alternate data streams before touching content.
 async function resolveTarget(missing=false){
 let p=root;const ancestors=[];
 for(let i=-1;i<parts.length;i++){
 if(i>=0)p=path.win32.join(p,parts[i]);
 let s;try{s=await stat(p)}catch(e){if(missing&&i===parts.length-1&&e.code==="ENOENT")return {p,s:null,ancestors};throw e}
 if(s.isSymbolicLink()||s.isFile()&&s.nlink!==1n||(!s.isFile()&&!s.isDirectory()))throw deny("unsafe_path");
 const real=await realpath(p);
 if(path.win32.normalize(real).toLowerCase()!==path.win32.normalize(p).toLowerCase())throw deny("path_alias_denied");
 if(i<parts.length-1&&!s.isDirectory())throw deny("not_directory");
 if(i<parts.length-1)ancestors.push([p,s]);else return {p,s,ancestors};
 }
 }
 async function recheck(x,missing=false){
 await authorize();const y=await resolveTarget(missing);checkScope();
 if(x.ancestors.length!==y.ancestors.length||x.ancestors.some(([p,s],i)=>p!==y.ancestors[i][0]||!same(s,y.ancestors[i][1]))||Boolean(x.s)!==Boolean(y.s)||x.s&&version(x.s)!==version(y.s))throw deny("file_changed");
 return y;
 }
 const creating=name==="fs_create"||name==="fs_mkdir",x=await resolveTarget(creating);
 let result;
 if(name==="fs_stat"){await recheck(x);result=metadata(target,x.s)}
 else if(name==="fs_list"){
 if(!x.s.isDirectory())throw deny("not_directory");const offset=args.offset??0;if(offset<0||offset>C.ai.scanMax)throw deny("invalid_range");
 const rows=await readdir(x.p,{withFileTypes:true});if(rows.length>C.ai.scanMax)throw deny("scan_limit");
 const listPolicy=await loadPolicy(),visible=[];for(const e of rows){if(!e.isFile()&&!e.isDirectory())continue;try{const child=normalizePath(path.win32.join(target,e.name));if(!protectedPaths.some(p=>{const k=child.toLowerCase(),v=normalizePath(p).toLowerCase();return k===v||k.startsWith(v+"\\")})&&previewPermission(listPolicy,[{path:child,mask:8}]).decision==="auto")visible.push({name:e.name,kind:e.isDirectory()?"directory":"file"})}catch{}}
 await recheck(x);const latest=await loadPolicy();const filtered=visible.filter(e=>previewPermission(latest,[{path:path.win32.join(target,e.name),mask:8}]).decision==="auto");filtered.sort((a,b)=>Number(b.kind==="directory")-Number(a.kind==="directory")||a.name.localeCompare(b.name));result={items:filtered.slice(offset,offset+C.maxList),next:offset+C.maxList<filtered.length?offset+C.maxList:null};
 }else if(name==="fs_read"){
 if(!x.s.isFile())throw deny("not_file");const offset=args.offset??0,length=args.length??C.ai.readBytes;
 if(offset<0||length<1||length>C.ai.readBytes)throw deny("invalid_range");
 const h=await open(x.p,constants.O_RDONLY|(constants.O_NOFOLLOW||0));try{const s=await h.stat({bigint:true});if(!s.isFile()||version(s)!==version(x.s))throw deny("file_changed");const data=Buffer.alloc(Math.min(length,Math.max(0,Number(s.size)-offset)));let n=0;while(n<data.length){const r=await h.read(data,n,data.length-n,offset+n);if(!r.bytesRead)break;n+=r.bytesRead}await transferPolicy?.pace(n,checkScope);await recheck(x);bytes=n;const encoding=args.encoding??"base64";result={...metadata(target,s),offset,next:n>0&&offset+n<Number(s.size)?offset+n:null,encoding,content:data.subarray(0,n).toString(encoding)}}finally{await h.close()}
 }else if(name==="fs_create"||name==="fs_write"){
 if(creating?x.s!==null:!x.s.isFile()||version(x.s)!==args.version)throw deny("file_conflict");
 const encoding=args.encoding??"utf8";if(encoding==="base64"&&!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(args.content))throw deny("invalid_content");
 if(args.content.length>Math.ceil(C.maxFileBytes/3)*4+C.maxFileBytes)throw deny("too_large");
 const data=Buffer.from(args.content,encoding);if(data.length>C.maxFileBytes)throw deny("too_large");bytes=data.length;
 await transferPolicy?.pace(bytes,checkScope);await recheck(x,creating);
 // Exclusive creation; updates use a verified handle without truncating before checking identity.
 const h=await open(x.p,creating?"wx":constants.O_RDWR|(constants.O_NOFOLLOW||0),0o600);
 try{const s=await h.stat({bigint:true});if(!s.isFile()||!creating&&version(s)!==version(x.s)||s.nlink!==1n)throw deny("file_changed");
 await authorize();const current=await resolveTarget();checkScope();if(!same(s,current.s)||current.ancestors.some(([p,t],i)=>!x.ancestors[i]||!same(t,x.ancestors[i][1])))throw deny("file_changed");
 if(creating){await h.writeFile(data);await h.sync()}else{if(s.size>BigInt(C.maxFileBytes))throw deny("too_large_for_safe_replace");const original=await h.readFile();if(BigInt(original.length)!==s.size)throw deny("file_changed");try{let n=0;while(n<data.length){const w=await h.write(data,n,data.length-n,n);if(!w.bytesWritten)throw deny("write_failed");n+=w.bytesWritten}await h.truncate(data.length);await h.sync()}catch(e){try{let n=0;while(n<original.length){const w=await h.write(original,n,original.length-n,n);if(!w.bytesWritten)throw deny("rollback_failed");n+=w.bytesWritten}await h.truncate(original.length);await h.sync()}catch{throw deny("rollback_failed")}throw e}}result=metadata(target,await h.stat({bigint:true}));}finally{await h.close()}
 }else if(name==="fs_mkdir"){if(x.s)throw deny("file_conflict");await recheck(x,true);await mkdir(x.p);result=metadata(target,await stat(x.p))}
 else if(name==="fs_delete"){if(args.confirm!==true||version(x.s)!==args.version)throw deny("confirmation_or_version_required");await recheck(x);if(x.s.isDirectory())await rmdir(x.p);else await unlink(x.p);result={deleted:true}}
 ok=true;return result;
 }finally{const durationMs=Math.round(performance.now()-start);record({event:"authorized_path_crud",trace,operation:Object.hasOwn(specs,name)?name:"unknown",ok,durationMs,bytes,KBps:durationMs>0?bytes/1024*1000/durationMs:null})}
 };
 return queue.run(specs[name]?.[0]===8,run);
 }
 // Workspace-only operations: independent, serial staging and explicit auto permission.
 const W=C.workspaceUI,exec=promisify(execFile);let workspaceQueue=Promise.resolve();
 function serial(fn){const result=workspaceQueue.then(fn);workspaceQueue=result.catch(()=>{});return result}
 function protectedTarget(p){const key=p.toLowerCase();return protectedPaths.some(v=>{const k=normalizePath(v).toLowerCase();return key===k||key.startsWith(k+"\\")||k.startsWith(key+(key.endsWith("\\")?"":"\\"))})}
 async function auto(p,mask,guard){guard();if(platform!=="win32"||process.platform!=="win32")throw deny("windows_required");if(protectedTarget(p)||p===path.win32.parse(p).root||p==="ALL")throw deny("protected_path");if(previewPermission(await loadPolicy(),[{path:p,mask}]).decision!=="auto")throw deny("file_permission_denied");guard()}
 async function verified(p,v,guard,mask=8){await auto(p,mask,guard);const m=await call("fs_stat",{path:p},guard);if(v!==undefined&&m.version!==v)throw deny("file_conflict");return m}
 async function checkStage(p,v,previous,tmp,guard){await auto(p,4,guard);await snapshot(p,v,previous);await auto(tmp,4,guard)}
 async function cleanTemp(tmp,identity){try{const current=await stat(tmp);if(identity&&same(identity,current))await unlink(tmp)}catch{}}
 async function stagedCopy(src,dest,meta,guard){
  const target=await snapshot(dest,undefined);const tmp=path.win32.join(path.win32.dirname(dest),".cluster-"+randomUUID()+".tmp");
  let identity=null;
  try{await checkStage(dest,undefined,target,tmp,guard);await verified(src,meta.version,guard);await copyFile(src,tmp,constants.COPYFILE_EXCL);identity=await stat(tmp);
   await verified(src,meta.version,guard);await checkStage(dest,undefined,target,tmp,guard);
   if(!same(identity,await stat(tmp))||!identity.isFile()||identity.nlink!==1n||(await realpath(tmp)).toLowerCase()!==tmp.toLowerCase())throw deny("file_changed");
   await publishNewFile(tmp,dest,{revalidate:async()=>{await checkStage(dest,undefined,target,tmp,guard);await verified(src,meta.version,guard);if(!same(identity,await stat(tmp))||(await realpath(tmp)).toLowerCase()!==tmp.toLowerCase())throw deny("file_changed")}});return metadata(dest,await stat(dest))
  }finally{await cleanTemp(tmp,identity)}
 }
 async function transfer(operation,args,guard=()=>{}){return serial(async()=>{
  const start=performance.now();let ok=false,bytes=0,count=0;
  try{
   if(!["workspace.copy","workspace.move","workspace.rename"].includes(operation)||typeof args.version!=="string")throw deny("invalid_arguments");
   const src=normalizePath(args.path),dest=normalizePath(args.destination),a=src.toLowerCase(),b=dest.toLowerCase();
   if(a===b||b.startsWith(a+"\\"))throw deny("invalid_destination");
   const moving=operation!=="workspace.copy";
   const meta=await verified(src,args.version,guard,moving?9:8);await auto(dest,4,guard);
   // All destination parents are validated, and the destination must not exist.
   const target=await snapshot(dest,undefined);
   if(moving){
    await verified(src,meta.version,guard,9);await auto(dest,4,guard);await snapshot(dest,undefined,target);
    const ps=path.win32.join(process.env.SystemRoot||"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
    // .NET Move does not overwrite an existing destination; user paths travel via environment, never script interpolation.
    const script=meta.kind==="directory"?"[IO.Directory]::Move($env:CLUSTER_WS_SRC,$env:CLUSTER_WS_DST)":"[IO.File]::Move($env:CLUSTER_WS_SRC,$env:CLUSTER_WS_DST)";
    try{guard();await exec(ps,["-NoProfile","-NonInteractive","-Command","$ErrorActionPreference='Stop'; "+script],{windowsHide:true,timeout:C.permissionPolicy.timeoutMs,env:{...process.env,CLUSTER_WS_SRC:src,CLUSTER_WS_DST:dest}})}catch{throw deny("move_failed")}
    guard();const result=await verified(dest,undefined,guard);ok=true;return result;
   }
   async function copyNode(from,to,info,depth){
    if(++count>W.copyEntryMax||depth>W.copyDepthMax)throw deny("copy_limit");
    await auto(from,8,guard);await auto(to,4,guard);
    if(info.kind==="file"){const r=await stagedCopy(from,to,info,guard);bytes+=info.size;return r}
    // No recursive traversal through reparse points or unsafe aliases.
    const rows=await readdir(from,{withFileTypes:true});if(rows.some(e=>!e.isFile()&&!e.isDirectory())||count+rows.length>W.copyEntryMax)throw deny("unsafe_or_large_tree");
    await verified(from,info.version,guard);await call("fs_mkdir",{path:to},guard);
    for(const row of rows){const child=path.win32.join(from,row.name),out=path.win32.join(to,row.name),m=await verified(child,undefined,guard);await copyNode(child,out,m,depth+1)}
    await verified(from,info.version,guard);return verified(to,undefined,guard);
   }
   let result;try{result=await copyNode(src,dest,meta,0)}catch(e){if(meta.kind==="directory"&&count>1)throw deny("copy_incomplete");throw e}ok=true;return result;
  }finally{const durationMs=performance.now()-start;record({event:"workspace_transfer",operation,ok,bytes,count,durationMs:Math.round(durationMs),KBps:durationMs>0?bytes/1024*1000/durationMs:null})}
 })}
 async function patch(args,guard=()=>{}){return serial(async()=>{
  const start=performance.now();let ok=false,bytes=0,source=null,output=null,tmp=null,identity=null;
  try{
   const p=normalizePath(args.path),{version:expected,offset,length,content}=args;
   if(typeof expected!=="string"||!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<0||length>W.editBytes||typeof content!=="string"||content.length>Math.ceil(W.editBytes/3)*4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(content))throw deny("invalid_patch");
   const replacement=Buffer.from(content,"base64");if(replacement.length>W.editBytes)throw deny("too_large");
   const meta=await verified(p,expected,guard,12);if(meta.kind!=="file"||meta.size>W.patchMaxBytes||offset+length>meta.size)throw deny("invalid_patch_range");
   const target=await snapshot(p,expected);tmp=path.win32.join(path.win32.dirname(p),".cluster-"+randomUUID()+".tmp");
   await checkStage(p,expected,target,tmp,guard);source=await open(p,constants.O_RDONLY|(constants.O_NOFOLLOW||0));const original=await source.stat({bigint:true});
   if(version(original)!==expected||!original.isFile()||original.nlink!==1n)throw deny("file_changed");
   output=await open(tmp,"wx",0o600);identity=await output.stat({bigint:true});
   const buf=Buffer.alloc(W.patchBufferBytes);let written=0;
   async function write(data){let i=0;while(i<data.length){const n=(await output.write(data,i,data.length-i,written+i)).bytesWritten;if(!n)throw deny("write_failed");i+=n}written+=data.length}
   async function range(from,to){for(let pos=from;pos<to;){guard();await checkStage(p,expected,target,tmp,guard);const n=(await source.read(buf,0,Math.min(buf.length,to-pos),pos)).bytesRead;if(!n)throw deny("file_changed");await write(buf.subarray(0,n));pos+=n}}
   await range(0,offset);await write(replacement);await range(offset+length,meta.size);
   if(version(await source.stat({bigint:true}))!==expected)throw deny("file_changed");
   await output.sync();identity=await output.stat({bigint:true});await source.close();source=null;await output.close();output=null;
   await checkStage(p,expected,target,tmp,guard);
   if(!same(identity,await stat(tmp))||!identity.isFile()||identity.nlink!==1n||(await realpath(tmp)).toLowerCase()!==tmp.toLowerCase())throw deny("file_changed");
   guard();await rename(tmp,p);bytes=written;ok=true;return {...metadata(p,await stat(p)),replacementBytes:replacement.length};
  }finally{await source?.close().catch(()=>{});await output?.close().catch(()=>{});if(tmp)await cleanTemp(tmp,identity);const durationMs=performance.now()-start;record({event:"workspace_patch",ok,bytes,durationMs:Math.round(durationMs),KBps:durationMs>0?bytes/1024*1000/durationMs:null})}
 })}
 return {tools:[...tools,...uploadTools,...Object.keys(PATH_AGENT.schemas).filter(n=>n.startsWith("fs_rag_")||["env_add","env_remove"].includes(n)).map(name=>({name,description:"Authorized path RAG: "+name,inputSchema:{type:"object",properties:PATH_AGENT.schemas[name],required:PATH_AGENT.required[name],additionalProperties:false},annotations:{readOnlyHint:name.startsWith("fs_rag_")}})),{name:"env_list",description:"Discover currently authorized absolute paths; does not grant access",inputSchema:{type:"object",properties:{},required:[],additionalProperties:false},annotations:{readOnlyHint:true}}],call,transfer,patch,close:async()=>{await workspaceQueue;await uploads.close()}};
}
