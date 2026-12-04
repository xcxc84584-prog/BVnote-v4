import {lstat,realpath,open,readdir,unlink,mkdir,rmdir} from "node:fs/promises";
import {constants} from "node:fs";
import path from "node:path";
import {randomUUID,createHash} from "node:crypto";
import {CORE} from "../linkcore.js";
import {normalizePath,previewPermission} from "../agent-permission-policy.js";
const C=CORE.agentAPI;
const deny=code=>Object.assign(Error(code),{code});
const str={type:"string"},int={type:"integer"},bool={type:"boolean"};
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
export function createAuthorizedPathAPI({loadPolicy,approve=async()=>false,record=()=>{},protectedPaths=[],platform=process.platform}={}){
 if(typeof loadPolicy!=="function")throw deny("policy_required");
 const tools=Object.entries(specs).map(([name,[mask,properties,required]])=>({name,description:"Local authorized filesystem: "+name,inputSchema:{type:"object",properties,required,additionalProperties:false},annotations:{readOnlyHint:mask===8,destructiveHint:["fs_write","fs_delete"].includes(name)}}));
 let queue=Promise.resolve();
 async function call(name,args={}){
 const run=async()=>{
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
 const p=await loadPolicy();const result=previewPermission(p,[{path:target,mask}]);const decision=result.decision;const rule=JSON.stringify(p.rules.find(r=>r.path===result.decisions[0].rule));
 if(decision==="deny")throw deny("file_permission_denied");
 if(decision==="allow"&&approvedRule!==rule){if(!await approve({trace,operation:name,path:target,mask}))throw deny("approval_required");approvedRule=rule;const latest=await loadPolicy(),again=previewPermission(latest,[{path:target,mask}]);if(again.decision==="deny"||JSON.stringify(latest.rules.find(r=>r.path===again.decisions[0].rule))!==rule)throw deny("policy_changed")}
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
 await authorize();const y=await resolveTarget(missing);
 if(x.ancestors.length!==y.ancestors.length||x.ancestors.some(([p,s],i)=>p!==y.ancestors[i][0]||!same(s,y.ancestors[i][1]))||Boolean(x.s)!==Boolean(y.s)||x.s&&version(x.s)!==version(y.s))throw deny("file_changed");
 return y;
 }
 const creating=name==="fs_create"||name==="fs_mkdir",x=await resolveTarget(creating);
 let result;
 if(name==="fs_stat"){await recheck(x);result=metadata(target,x.s)}
 else if(name==="fs_list"){
 if(!x.s.isDirectory())throw deny("not_directory");const offset=args.offset??0;if(offset<0||offset>C.ai.scanMax)throw deny("invalid_range");
 const rows=await readdir(x.p,{withFileTypes:true});if(rows.length>C.ai.scanMax)throw deny("scan_limit");
 const visible=[];for(const e of rows){if(!e.isFile()&&!e.isDirectory())continue;try{const child=normalizePath(path.win32.join(target,e.name));if(!protectedPaths.some(p=>child.toLowerCase()===normalizePath(p).toLowerCase())&&previewPermission(await loadPolicy(),[{path:child,mask:8}]).decision==="auto")visible.push({name:e.name,kind:e.isDirectory()?"directory":"file"})}catch{}}
 await recheck(x);const latest=await loadPolicy();const filtered=visible.filter(e=>previewPermission(latest,[{path:path.win32.join(target,e.name),mask:8}]).decision==="auto");filtered.sort((a,b)=>a.name.localeCompare(b.name));result={items:filtered.slice(offset,offset+C.maxList),next:offset+C.maxList<filtered.length?offset+C.maxList:null};
 }else if(name==="fs_read"){
 if(!x.s.isFile())throw deny("not_file");const offset=args.offset??0,length=args.length??C.ai.readBytes;
 if(offset<0||length<1||length>C.ai.readBytes)throw deny("invalid_range");
 const h=await open(x.p,constants.O_RDONLY|(constants.O_NOFOLLOW||0));try{const s=await h.stat({bigint:true});if(!s.isFile()||version(s)!==version(x.s))throw deny("file_changed");const data=Buffer.alloc(Math.min(length,Math.max(0,Number(s.size)-offset)));let n=0;while(n<data.length){const r=await h.read(data,n,data.length-n,offset+n);if(!r.bytesRead)break;n+=r.bytesRead}await recheck(x);bytes=n;const encoding=args.encoding??"base64";result={...metadata(target,s),offset,next:n>0&&offset+n<Number(s.size)?offset+n:null,encoding,content:data.subarray(0,n).toString(encoding)}}finally{await h.close()}
 }else if(name==="fs_create"||name==="fs_write"){
 if(creating?x.s!==null:!x.s.isFile()||version(x.s)!==args.version)throw deny("file_conflict");
 const encoding=args.encoding??"utf8";if(encoding==="base64"&&!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(args.content))throw deny("invalid_content");
 if(args.content.length>Math.ceil(C.maxFileBytes/3)*4+C.maxFileBytes)throw deny("too_large");
 const data=Buffer.from(args.content,encoding);if(data.length>C.maxFileBytes)throw deny("too_large");bytes=data.length;
 await recheck(x,creating);
 // Exclusive creation; updates use a verified handle without truncating before checking identity.
 const h=await open(x.p,creating?"wx":constants.O_RDWR|(constants.O_NOFOLLOW||0),0o600);
 try{const s=await h.stat({bigint:true});if(!s.isFile()||!creating&&version(s)!==version(x.s)||s.nlink!==1n)throw deny("file_changed");
 await authorize();const current=await resolveTarget();if(!same(s,current.s)||current.ancestors.some(([p,t],i)=>!x.ancestors[i]||!same(t,x.ancestors[i][1])))throw deny("file_changed");
 if(creating){await h.writeFile(data);await h.sync()}else{if(s.size>BigInt(C.maxFileBytes))throw deny("too_large_for_safe_replace");const original=await h.readFile();if(BigInt(original.length)!==s.size)throw deny("file_changed");try{let n=0;while(n<data.length){const w=await h.write(data,n,data.length-n,n);if(!w.bytesWritten)throw deny("write_failed");n+=w.bytesWritten}await h.truncate(data.length);await h.sync()}catch(e){try{let n=0;while(n<original.length){const w=await h.write(original,n,original.length-n,n);if(!w.bytesWritten)throw deny("rollback_failed");n+=w.bytesWritten}await h.truncate(original.length);await h.sync()}catch{throw deny("rollback_failed")}throw e}}result=metadata(target,await h.stat({bigint:true}));}finally{await h.close()}
 }else if(name==="fs_mkdir"){if(x.s)throw deny("file_conflict");await recheck(x,true);await mkdir(x.p);result=metadata(target,await stat(x.p))}
 else if(name==="fs_delete"){if(args.confirm!==true||version(x.s)!==args.version)throw deny("confirmation_or_version_required");await recheck(x);if(x.s.isDirectory())await rmdir(x.p);else await unlink(x.p);result={deleted:true}}
 ok=true;return result;
 }finally{const durationMs=Math.round(performance.now()-start);record({event:"authorized_path_crud",trace,operation:Object.hasOwn(specs,name)?name:"unknown",ok,durationMs,bytes,KBps:durationMs>0?bytes/1024*1000/durationMs:null})}
 };
 const p=queue.then(run);queue=p.catch(()=>{});return p;
 }
 return {tools,call};
}
