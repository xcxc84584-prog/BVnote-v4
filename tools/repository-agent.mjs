import path from "node:path";
import {randomUUID} from "node:crypto";
import {CORE} from "../linkcore.js";
import {normalizePath,previewPermission} from "../agent-permission-policy.js";
import {REPOSITORY_AGENT as S} from "../remote-agent-protocol.js";
const W=CORE.workspace,R=CORE.repositories,A=CORE.agentAPI,fail=code=>Object.assign(Error(code),{code});
const uuid=s=>typeof s==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const repoId=s=>typeof s==="string"&&s.startsWith("repo_")&&uuid(s.slice(5));
export function createRepositoryAgent({fs,binding,loadPolicy=()=>({enabled:false,rules:[]}),record=()=>{}}){
 const tools=Object.entries(S.schemas).map(([name,properties])=>({name,description:"Current authorized local repository: "+name,inputSchema:{type:"object",properties,required:S.required[name],additionalProperties:false},annotations:{readOnlyHint:S.permissions[name]==="read",destructiveHint:name==="repo_delete"}}));
 let queue=Promise.resolve();
 async function execute(name,args,actor){
  const start=performance.now(),trace=randomUUID();let ok=false,bytes=0;
  try{
   const schema=S.schemas[name];if(!Object.hasOwn(S.schemas,name)||!schema||!args||typeof args!=="object"||Array.isArray(args)||S.required[name].some(k=>!Object.hasOwn(args,k))||Object.keys(args).some(k=>!Object.hasOwn(schema,k)||(schema[k].type==="integer"?!Number.isSafeInteger(args[k]):typeof args[k]!==schema[k].type)))throw fail("invalid_arguments");
   const context=binding();if(!context?.owner||!uuid(context.marker)||!actor?.name||actor.owner&&actor.owner!==context.owner||actor.valid&&!actor.valid())throw fail("local_repository_not_bound");
   const guard=()=>{const b=binding();if(!b||b.owner!==context.owner||b.scope!==context.scope||b.marker!==context.marker||b.mainRepository!==context.mainRepository||actor.valid&&!actor.valid())throw fail("scope_expired")};
   if(name==="repo_context"){
    const policy=await loadPolicy(),candidates=[];
    for(const r of policy.rules||[]){if(r.path==="ALL")continue;try{const p=normalizePath(r.path),markerPath=path.win32.join(p,S.markerFile),manifestPath=path.win32.join(p,CORE.storage.manifest);if(previewPermission(policy,[{path:markerPath,mask:8},{path:manifestPath,mask:8}]).decision!=="auto")continue;guard();const m=await fs.call("fs_read",{path:markerPath,length:A.ai.readBytes,encoding:"utf8"},guard),v=await fs.call("fs_read",{path:manifestPath,length:A.ai.readBytes,encoding:"utf8"},guard);guard();if(m.next!==null||v.next!==null)continue;const marker=JSON.parse(m.content),manifest=JSON.parse(v.content);if(marker.owner===context.owner&&marker.marker===context.marker&&manifest.owner===context.owner&&manifest.schema===CORE.schema)candidates.push(p)}catch(e){if(e.code==="scope_expired")throw e}}
    ok=true;return {root:candidates.length===1?candidates[0]:null,scope:context.scope,path:context.mainRepository||null,reason:candidates.length===1?null:"explicit_root_path_required"};
   }
   if(args.path===undefined)args={...args,path:context.mainRepository||""};
   const root=normalizePath(args.root);if(root==="ALL")throw fail("invalid_path");
   const ids=args.path===""?[]:args.path.split("/");if(ids.length>A.ai.depthMax||!ids.every(repoId)||context.scope!=="root"&&!ids.includes(context.scope))throw fail("outside_scope");
   const repo=path.win32.join(root,...ids.flatMap(id=>[R.directory,id]));
   const call=async(op,p,extra={})=>{guard();const v=await fs.call(op,{path:p,...extra},guard);guard();return v};
   const readJson=async p=>{let offset=0,size=null,version=null;const chunks=[];do{const r=await call("fs_read",p,{offset,length:A.ai.readBytes,encoding:"base64"});if(r.size>A.ai.jsonBytes||size!==null&&(r.size!==size||r.version!==version))throw fail("file_changed");size=r.size;version=r.version;chunks.push(Buffer.from(r.content,"base64"));if(r.next!==null&&r.next<=offset)throw fail("invalid_range");offset=r.next}while(offset!==null);const data=Buffer.concat(chunks);if(data.length!==size)throw fail("invalid_entry");return {value:JSON.parse(data.toString("utf8")),version}};
   const marker=(await readJson(path.win32.join(root,S.markerFile))).value;
   const manifest=(await readJson(path.win32.join(root,CORE.storage.manifest))).value;
   if(marker.marker!==context.marker||marker.owner!==context.owner||manifest.owner!==context.owner||manifest.schema!==CORE.schema)throw fail("outside_scope");
   let current=root;for(const id of ids){current=path.win32.join(current,R.directory,id);const m=(await readJson(path.win32.join(current,R.manifest))).value;if(m.id!==id||m.owner!==context.owner||m.schema!==R.schema)throw fail("owner_mismatch")}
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
   if(name==="repo_list"){
    const p=path.win32.join(repo,R.directory),pg=await list(p),items=[];
    for(const x of pg.items){if(x.kind!=="directory"||!repoId(x.name))continue;const m=(await readJson(path.win32.join(p,x.name,R.manifest))).value;if(m.owner!==context.owner||m.id!==x.name||m.schema!==R.schema)throw fail("owner_mismatch");items.push({id:m.id,name:String(m.name||"").slice(0,R.nameMax),path:[args.path,m.id].filter(Boolean).join("/")})}result={items,next:pg.next};
   }else if(name==="repo_entries"){
    const pg=await list(entries),items=[];for(const x of pg.items){if(x.kind!=="file"||!x.name.endsWith(".json")||!uuid(x.name.slice(0,-5)))continue;const {value:r,version}=await entry(x.name.slice(0,-5));items.push({id:r.id,kind:r.kind,createdAt:r.createdAt,role:r.role,agentName:typeof r.agentName==="string"?r.agentName.slice(0,100):undefined,name:typeof r.name==="string"?r.name.slice(0,A.ai.fileNameBytes):undefined,size:r.size,version})}result={items,next:pg.next};
   }else if(name==="repo_read"){
    const {value:r,version}=await entry(args.id);const offset=args.offset??0;if(offset<0||offset>A.ai.jsonBytes)throw fail("invalid_range");const text=r.kind===W.kinds.text?String(r.text||""):undefined,value=text===undefined?undefined:text.slice(offset,offset+S.textChars);result={id:r.id,kind:r.kind,role:r.role,agentName:typeof r.agentName==="string"?r.agentName.slice(0,100):undefined,createdAt:r.createdAt,pinned:!!r.pinned,version,...(value===undefined?{name:r.name,mime:r.mime,size:r.size}:{text:value,next:offset+value.length<text.length?offset+value.length:null})};
   }else if(name==="repo_read_attachment"){
    const {value:r}=await entry(args.id);if(r.kind!==W.kinds.file)throw fail("not_attachment");const length=args.length??S.fileBytes,offset=args.offset??0;if(offset<0||length<1||length>S.fileBytes)throw fail("invalid_range");const v=await call("fs_read",path.win32.join(files,r.id),{offset,length,encoding:"base64"});if(v.size!==r.size)throw fail("attachment_size_mismatch");result={id:r.id,offset,size:v.size,next:v.next,contentBase64:v.content};bytes=Buffer.from(v.content,"base64").length;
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
 return {tools,call(name,args,actor){const p=queue.then(()=>execute(name,args,actor));queue=p.catch(()=>{});return p}};
}
