import path from "node:path";
import {randomUUID} from "node:crypto";
import {createReadWriteQueue} from "../agent-toolbox.js";
import {CORE} from "../linkcore.js";
import {normalizePath,previewPermission} from "../agent-permission-policy.js";
import {REPOSITORY_AGENT as S,TRANSFER_PROFILE as P} from "../remote-agent-protocol.js";
import {createRagSource,callRag,isRagText} from "../agent-rag.js";
const W=CORE.workspace,R=CORE.repositories,A=CORE.agentAPI,fail=code=>Object.assign(Error(code),{code});
const uuid=s=>typeof s==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const repoId=s=>typeof s==="string"&&s.startsWith("repo_")&&uuid(s.slice(5));
const readParallel=P.parallel;
// Bound in-flight work and drain a batch before surfacing an error.
async function readBatch(items,fn){const out=[];for(let i=0;i<items.length;i+=readParallel){const results=await Promise.allSettled(items.slice(i,i+readParallel).map(fn));const error=results.find(x=>x.status==="rejected");if(error)throw error.reason;out.push(...results.map(x=>x.value))}return out}
export function createRepositoryAgent({fs,binding,loadPolicy=()=>({enabled:false,rules:[]}),record=()=>{},resolveRoot=async()=>null,transferPolicy=null,rootStore=null}){
 const tools=Object.entries(S.schemas).map(([name,properties])=>({name,description:"Current authorized local repository: "+name,inputSchema:{type:"object",properties,required:S.required[name],additionalProperties:false},annotations:{readOnlyHint:S.permissions[name]==="read",destructiveHint:name==="repo_delete"}}));
 const queue=createReadWriteQueue(readParallel);let rootCache=rootStore?.load()??null;const transfers=new Map();
 async function execute(name,args,actor){
  const start=performance.now(),trace=randomUUID();let ok=false,bytes=0;
  try{
   const internalAudit=actor?.internal&&["repo_ps_record","repo_ps_probe","repo_ps_location"].includes(name);
   const schema=internalAudit?{...(name==="repo_ps_record"?{record:{type:"string"}}:{}),root:{type:"string"},path:{type:"string"}}:S.schemas[name];if((!Object.hasOwn(S.schemas,name)&&!internalAudit)||!schema||!args||typeof args!=="object"||Array.isArray(args)||(S.required[name]||(name==="repo_ps_location"?["path"]:name==="repo_ps_probe"?["root","path"]:["record"])).some(k=>!Object.hasOwn(args,k))||Object.keys(args).some(k=>!Object.hasOwn(schema,k)||(schema[k].type==="integer"?!Number.isSafeInteger(args[k]):typeof args[k]!==schema[k].type)))throw fail("invalid_arguments");
   const context=binding();if(!context?.owner||!uuid(context.marker)||!actor?.name||actor.owner&&actor.owner!==context.owner||actor.valid&&!actor.valid())throw fail("local_repository_not_bound");
   const guard=()=>{const b=binding();if(!b||b.owner!==context.owner||b.scope!==context.scope||b.marker!==context.marker||b.mainRepository!==context.mainRepository&&!(name==="repo_ps_record"&&actor.internal&&actor.auditPath===args.path)||actor.valid&&!actor.valid())throw fail("scope_expired")};
   async function discoverRoot(){
    const started=performance.now(),cacheKey=JSON.stringify([context.owner,context.marker,context.rootName]);
    const candidates=new Map();
    async function validate(hint){
     try{
      const p=normalizePath(hint);if(p==="ALL")return null;
      const markerPath=path.win32.join(p,S.markerFile),manifestPath=path.win32.join(p,CORE.storage.manifest);
      const policy=await loadPolicy();
      if(previewPermission(policy,[{path:markerPath,mask:8},{path:manifestPath,mask:8}]).decision!=="auto")return null;
      guard();const m=await fs.call("fs_read",{path:markerPath,length:A.ai.readBytes,encoding:"utf8"},guard),v=await fs.call("fs_read",{path:manifestPath,length:A.ai.readBytes,encoding:"utf8"},guard);guard();
      if(m.next!==null||v.next!==null)return null;
      const marker=JSON.parse(m.content),manifest=JSON.parse(v.content);
      return marker.owner===context.owner&&marker.marker===context.marker&&manifest.owner===context.owner&&manifest.schema===CORE.schema?p:null;
     }catch(e){if(e.code==="scope_expired")throw e;return null}
    }
    async function add(hints){for(const hint of hints){const p=await validate(hint);if(p)candidates.set(p.toLowerCase(),p)}}
    const finish=(root,source)=>{const next=root?{key:cacheKey,path:root}:null;if(JSON.stringify(rootCache)!==JSON.stringify(next))rootStore?.save(next);rootCache=next;record({event:"repository_root_resolution",ok:!!root,source,candidateCount:candidates.size,durationMs:Math.round(performance.now()-started)});return root};
    if(rootCache?.key===cacheKey){const p=await validate(rootCache.path);if(p)return finish(p,"cache");rootStore?.save(null);rootCache=null}
    const policy=await loadPolicy(),roots=new Set();
    for(const rule of policy.rules||[]){if(rule.path==="ALL")continue;try{let p=normalizePath(rule.path);for(let i=0;i<=A.ai.depthMax;i++){roots.add(p);const parent=path.win32.dirname(p);if(parent===p)break;p=parent}}catch{}}
    await add(roots);
    if(candidates.size)return finish(candidates.size===1?[...candidates.values()][0]:null,"policy");
    const supplied=await resolveRoot(context,{guard});await add((Array.isArray(supplied)?supplied:[supplied]).filter(Boolean));
    return finish(candidates.size===1?[...candidates.values()][0]:null,"discovery");
   }
   if(name==="repo_context"){const root=await discoverRoot();ok=true;return {root,scope:context.scope,path:context.mainRepository||null,reason:root?null:"explicit_root_path_required"};
   }
   if(args.path===undefined)args={...args,path:context.mainRepository||""};
   let root=args.root===undefined?await discoverRoot():normalizePath(args.root);if(!root)throw fail("explicit_root_path_required");if(root==="ALL")throw fail("invalid_path");
   if(path.win32.basename(root).toLowerCase()===R.directory.toLowerCase()){const parent=path.win32.dirname(root);try{const v=await fs.call("fs_read",{path:path.win32.join(parent,S.markerFile),length:A.ai.readBytes,encoding:"utf8"},guard);const m=JSON.parse(v.content);if(m.owner===context.owner&&m.marker===context.marker)root=parent}catch(e){if(e.code==="scope_expired")throw e}}
   const ids=args.path===""?[]:args.path.split("/");if(ids.length>A.ai.depthMax||!ids.every(repoId)||context.scope!=="root"&&!ids.includes(context.scope))throw fail("outside_scope");
   const repo=path.win32.join(root,...ids.flatMap(id=>[R.directory,id]));
   const call=async(op,p,extra={})=>{guard();const v=await fs.call(op,{path:p,...extra},guard);guard();return v};
   const readJson=async p=>{let offset=0,size=null,version=null;const chunks=[];do{const r=await call("fs_read",p,{offset,length:A.ai.readBytes,encoding:"base64"});if(r.size>A.ai.jsonBytes||size!==null&&(r.size!==size||r.version!==version))throw fail("file_changed");size=r.size;version=r.version;chunks.push(Buffer.from(r.content,"base64"));if(r.next!==null&&r.next<=offset)throw fail("invalid_range");offset=r.next}while(offset!==null);const data=Buffer.concat(chunks);if(data.length!==size)throw fail("invalid_entry");return {value:JSON.parse(data.toString("utf8")),version}};
   const [{value:marker},{value:manifest}]=await readBatch([path.win32.join(root,S.markerFile),path.win32.join(root,CORE.storage.manifest)],readJson);
   if(marker.marker!==context.marker||marker.owner!==context.owner||manifest.owner!==context.owner||manifest.schema!==CORE.schema)throw fail("outside_scope");
   let current=root,lastManifest=null;for(const id of ids){current=path.win32.join(current,R.directory,id);let m;try{m=(await readJson(path.win32.join(current,R.manifest))).value}catch(e){if(e.code==="ENOENT"&&internalAudit)throw fail("repository_not_found");throw e}if(m.id!==id||m.owner!==context.owner||m.schema!==R.schema)throw fail("owner_mismatch");lastManifest=m}
   if(name!=="repo_list"&&!ids.length)throw fail("repository_required");
   const entries=path.win32.join(repo,W.entries),files=path.win32.join(repo,R.files);
   const entryPath=id=>{if(!uuid(id))throw fail("invalid_id");return path.win32.join(entries,id+".json")};
   const entry=async id=>{const r=await readJson(entryPath(id));if(r.value.id!==id||r.value.schema!==W.schema||!Object.values(W.kinds).includes(r.value.kind)||typeof r.value.createdAt!=="string"||!Number.isFinite(Date.parse(r.value.createdAt))||r.value.kind===W.kinds.text&&typeof r.value.text!=="string"||r.value.kind===W.kinds.file&&(typeof r.value.name!=="string"||typeof r.value.mime!=="string"||!Number.isSafeInteger(r.value.size)||r.value.size<0))throw fail("invalid_entry");return r};
   const missing=e=>e?.code==="ENOENT";
   const list=async p=>{const offset=args.offset??0;if(offset<0||offset>A.ai.scanMax)throw fail("invalid_range");try{return await call("fs_list",p,{offset})}catch(e){if(missing(e))return {items:[],next:null};throw e}};
   const ensure=async p=>{try{const s=await call("fs_stat",p);if(s.kind!=="directory")throw fail("not_directory")}catch(e){if(!missing(e))throw e;await call("fs_mkdir",p)}};
   const dirty=async()=>{const p=path.win32.join(repo,W.indexDirty);try{const s=await call("fs_stat",p);if(s.kind!=="file")throw fail("invalid_index_marker")}catch(e){if(!missing(e))throw e;await call("fs_create",p,{content:"1",encoding:"utf8"})}};
   const base=kind=>({schema:W.schema,id:randomUUID(),kind,role:W.messages.roles.agent,agentName:actor.name,createdAt:new Date().toISOString(),pinned:false});
   let result;
   if(name.startsWith("repo_upload_")){
    const now=Date.now();for(const [id,t] of transfers)if(t.expiresAt<=now)transfers.delete(id);
    const transfer=async(op,args)=>{guard();const v=await fs.call("fs_upload_"+op,args,guard);guard();return v};
    const identity=JSON.stringify([context.owner,context.marker,context.scope,repo.toLowerCase(),actor.name]);
    if(name==="repo_upload_start"){
     if(!args.name.trim()||Buffer.byteLength(args.name)>A.ai.fileNameBytes||/[\\/:\x00-\x1f]/.test(args.name)||!args.mime||args.mime.length>128||args.total<1||args.total>(transferPolicy?.limitBytes()??A.transferMaxBytes)||!/^[a-f0-9]{64}$/.test(args.sha256))throw fail("invalid_attachment");
     if(transfers.size>=A.maxActiveGrants)throw fail("upload_limit");
     await ensure(entries);await ensure(files);
     const row={...base(W.kinds.file),name:args.name,mime:args.mime,size:args.total};
     const v=await transfer("start",{path:path.win32.join(files,row.id),total:args.total,sha256:args.sha256});
     transfers.set(v.session,{identity,row,sha256:args.sha256,expiresAt:v.expiresAt,published:false});
     result={...v,id:row.id,chunkBytes:Math.min(v.chunkBytes,S.fileBytes)};
    }else{
     const t=transfers.get(args.session);if(!t||t.identity!==identity)throw fail("upload_not_found");
     const op=name.slice("repo_upload_".length);
     if(op==="chunk"){if(args.content.length>Math.ceil(S.fileBytes/3)*4)throw fail("too_large");result=await transfer("chunk",{session:args.session,offset:args.offset,content:args.content,sha256:args.sha256});result.chunkBytes=Math.min(result.chunkBytes,S.fileBytes);bytes=Buffer.from(args.content,"base64").length}
     else if(op==="status"){result=t.published?{session:args.session,total:t.row.size,nextOffset:t.row.size,sha256:t.sha256,done:false,pendingMessage:true}:await transfer("status",{session:args.session});if(result.chunkBytes)result.chunkBytes=Math.min(result.chunkBytes,S.fileBytes)}
     else if(op==="abort"){if(t.published)throw fail("attachment_publication_pending");result=await transfer("abort",{session:args.session});transfers.delete(args.session)}
     else if(op==="finish"){
      if(!t.published){await dirty();await transfer("finish",{session:args.session});t.published=true}
      const row=t.row,bin=await call("fs_stat",path.win32.join(files,row.id));if(bin.kind!=="file"||bin.size!==row.size)throw fail("attachment_size_mismatch");
      try{const existing=await entry(row.id);if(existing.value.id!==row.id||existing.value.size!==row.size)throw fail("file_conflict")}catch(e){if(!missing(e))throw e;await call("fs_create",entryPath(row.id),{content:JSON.stringify(row),encoding:"utf8"})}
      transfers.delete(args.session);result={id:row.id,role:row.role,agentName:row.agentName,kind:row.kind,createdAt:row.createdAt,size:row.size,done:true};try{await dirty()}catch{result.indexRefreshRequired=true}
     }else throw fail("invalid_operation");
    }
   }else if(name==="repo_ps_location"){if(!actor.internal||actor.auditPath!==args.path||!lastManifest)throw fail("forbidden");result={name:String(lastManifest.name||"").slice(0,R.nameMax)||null};
   }else if(name==="repo_ps_probe"){
    if(!actor.internal||actor.auditPath!==args.path)throw fail("forbidden");
    const logDir=path.win32.join(repo,W.psLog.directory),target=path.win32.join(logDir,"0-00000000-0000-4000-8000-000000000000.json");
    guard();const policy=await loadPolicy();if(previewPermission(policy,[{path:target,mask:4}]).decision!=="auto")throw fail("audit_permission_required");
    try{const meta=await call("fs_stat",logDir);if(meta.kind!=="directory")throw fail("not_directory")}catch(e){if(!missing(e))throw e;if(previewPermission(policy,[{path:logDir,mask:4}]).decision!=="auto")throw fail("audit_permission_required")}
    guard();result={repositoryMatched:true,auditReady:true};
   }else if(name==="repo_ps_record"){
    if(!actor.internal)throw fail("forbidden");const log=JSON.parse(args.record);if(log?.type!=="powershell"||!uuid(log.id)||typeof log.state!=="string"||typeof log.command!=="string"||!Array.isArray(log.streams)||Buffer.byteLength(args.record)>A.ai.jsonBytes/2)throw fail("invalid_ps_record");if(!Number.isFinite(log.started)||log.started<0)throw fail("invalid_ps_record");const stamp=Number.isFinite(log.submitted)&&log.submitted>=0?log.submitted:log.started;const row={id:log.id,agentName:actor.name,createdAt:new Date(stamp).toISOString(),psRecord:log};const logDir=path.win32.join(repo,W.psLog.directory);await ensure(logDir);const target=path.win32.join(logDir,String(stamp)+"-"+log.id+".json");let previous=null;try{previous=await readJson(target)}catch(e){if(!missing(e))throw e}if(previous){if(previous.value.id!==log.id||(previous.value.psRecord?.submitted??previous.value.psRecord?.started)!==stamp||!["queued","running"].includes(previous.value.psRecord?.state)||previous.value.psRecord?.state==="running"&&["queued","running"].includes(log.state))throw fail("file_conflict");await call("fs_write",target,{version:previous.version,content:JSON.stringify(row),encoding:"utf8"})}else await call("fs_create",target,{content:JSON.stringify(row),encoding:"utf8"});result={id:row.id,role:W.messages.roles.agent};bytes=Buffer.byteLength(args.record);
   }else if(name==="repo_list"){
    const p=path.win32.join(repo,R.directory),pg=await list(p);
    const items=await readBatch(pg.items.filter(x=>x.kind==="directory"&&repoId(x.name)),async x=>{const m=(await readJson(path.win32.join(p,x.name,R.manifest))).value;if(m.owner!==context.owner||m.id!==x.name||m.schema!==R.schema)throw fail("owner_mismatch");return {id:m.id,name:String(m.name||"").slice(0,R.nameMax),path:[args.path,m.id].filter(Boolean).join("/")}});result={items,next:pg.next};
   }else if(name==="repo_entries"){
    const pg=await list(entries),items=await readBatch(pg.items.filter(x=>x.kind==="file"&&x.name.endsWith(".json")&&uuid(x.name.slice(0,-5))),async x=>{const {value:r,version}=await entry(x.name.slice(0,-5));if(r.psRecord?.type==="powershell")return null;return {id:r.id,kind:r.kind,createdAt:r.createdAt,role:r.role,agentName:typeof r.agentName==="string"?r.agentName.slice(0,100):undefined,name:typeof r.name==="string"?r.name.slice(0,A.ai.fileNameBytes):undefined,size:r.size,version}});result={items:items.filter(Boolean),next:pg.next};
   }else if(name==="repo_read"){
    const {value:r,version}=await entry(args.id);const offset=args.offset??0;if(offset<0||offset>A.ai.jsonBytes)throw fail("invalid_range");const text=r.kind===W.kinds.text?String(r.text||""):undefined,value=text===undefined?undefined:text.slice(offset,offset+S.textChars);result={id:r.id,kind:r.kind,role:r.role,agentName:typeof r.agentName==="string"?r.agentName.slice(0,100):undefined,createdAt:r.createdAt,pinned:!!r.pinned,version,...(value===undefined?{name:r.name,mime:r.mime,size:r.size}:{text:value,next:offset+value.length<text.length?offset+value.length:null})};
   }else if(name.startsWith("repo_rag_")){
    const {value:r}=await entry(args.id);if(r.kind!==W.kinds.file||!isRagText(r))throw fail("unsupported_attachment");const source=createRagSource({size:r.size,guard,read:async(offset,length)=>{const v=await call("fs_read",path.win32.join(files,r.id),{offset,length,encoding:"base64"});const b=Buffer.from(v.content,"base64");bytes+=b.length;return {size:v.size,version:v.version,bytes:b}}});result={id:r.id,name:r.name,...await callRag(name.slice(5),source,args)};
   }else if(name==="repo_read_attachment"){
    const {value:r}=await entry(args.id);if(r.kind!==W.kinds.file)throw fail("not_attachment");const length=args.length??S.fileBytes,offset=args.offset??0;if(offset<0||length<1||length>S.fileBytes)throw fail("invalid_range");const v=await call("fs_read",path.win32.join(files,r.id),{offset,length,encoding:"base64"});if(v.size!==r.size)throw fail("attachment_size_mismatch");result={id:r.id,offset,size:v.size,next:v.next,version:v.version,contentBase64:v.content};bytes=Buffer.from(v.content,"base64").length;
   }else if(name==="repo_comment"||name==="repo_upload"){
    const upload=name==="repo_upload";let row;
    if(upload){if(!args.name.trim()||Buffer.byteLength(args.name)>A.ai.fileNameBytes||/[\\/:\x00-\x1f]/.test(args.name)||!args.mime||args.mime.length>128||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(args.content))throw fail("invalid_attachment");bytes=Buffer.from(args.content,"base64").length;if(bytes>S.fileBytes)throw fail("too_large");row={...base(W.kinds.file),name:args.name,mime:args.mime,size:bytes}}
    else{if(!args.text.trim()||Buffer.byteLength(args.text)>S.fileBytes)throw fail("invalid_message");bytes=Buffer.byteLength(args.text);row={...base(W.kinds.text),text:args.text}}
    await ensure(entries);if(upload)await ensure(files);await dirty();
    let binary=null;if(upload)binary=await call("fs_create",path.win32.join(files,row.id),{content:args.content,encoding:"base64"});
    try{await call("fs_create",entryPath(row.id),{content:JSON.stringify(row),encoding:"utf8"})}catch(e){if(binary){try{await call("fs_delete",path.win32.join(files,row.id),{version:binary.version,confirm:true})}catch{throw fail("attachment_cleanup_pending")}}throw e}
    result={id:row.id,role:row.role,agentName:row.agentName,kind:row.kind,createdAt:row.createdAt};try{await dirty()}catch{result.indexRefreshRequired=true}
   }else if(name==="repo_delete"){
    if(args.confirm!==true)throw fail("confirmation_required");const {value:r,version}=await entry(args.id);if(version!==args.version)throw fail("file_conflict");let file=null;if(r.kind===W.kinds.file){file=await call("fs_stat",path.win32.join(files,r.id));if(file.kind!=="file"||file.size!==r.size)throw fail("attachment_size_mismatch")}
    await dirty();await call("fs_delete",entryPath(r.id),{version,confirm:true});result={id:r.id,deleted:true};if(file)try{await call("fs_delete",path.win32.join(files,r.id),{version:file.version,confirm:true})}catch{result.cleanupPending=true}try{await dirty()}catch{result.indexRefreshRequired=true}
   }else throw fail("invalid_operation");
   guard();ok=true;return result;
  }finally{const durationMs=Math.round(performance.now()-start);record({event:"authorized_repository_operation",trace,operation:name,ok,durationMs,bytes,KBps:durationMs>0?bytes*1000/1024/durationMs:0})}
 }
 return {tools,call(name,args,actor){return queue.run(S.permissions[name]==="read"||name==="repo_ps_probe",()=>execute(name,args,actor))}};
}
