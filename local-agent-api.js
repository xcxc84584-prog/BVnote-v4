import {CORE} from "./linkcore.js?v=0159";
import {createChatAgentAPI,chatAgentTools,chatFileTools} from "./chat-agent-tools.js?v=0159";
import {ragTools,isRagTool,isRagText,createRagSource,callRag} from "./agent-rag.js?v=0159";
import {readPlacement} from "./repository-placement-store.js?v=0159";
import {validatePlacementIndex} from "./repository-placement.js?v=0159";
const C=CORE.agentAPI.ai,R=CORE.repositories,W=CORE.workspace;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const repoId=s=>typeof s==="string"&&s.startsWith("repo_")&&uuid.test(s.slice(5));
const safeError=code=>Object.assign(new Error(code),{code});
const missing=e=>e?.name==="NotFoundError"||e?.code==="ENOENT";
function paths(path){if(typeof path!=="string")throw safeError("invalid_path");const p=path===""?[]:path.split("/");if(p.length>C.depthMax||!p.every(repoId))throw safeError("invalid_path");return p}
function integer(n,min,max){if(!Number.isSafeInteger(n)||n<min||n>max)throw safeError("invalid_range");return n}
export const localAgentTools=Object.freeze([
 {name:"list_repositories",description:"List immediate repositories below a repository path (empty path means root). Read only.",inputSchema:{type:"object",properties:{path:{type:"string"},offset:{type:"integer"}},required:["path"],additionalProperties:false}},
 {name:"list_entries",description:"List message and attachment metadata in a repository, excluding message text. Read only.",inputSchema:{type:"object",properties:{path:{type:"string"},offset:{type:"integer"}},required:["path"],additionalProperties:false}},
 {name:"search_entries",description:"Search text messages and attachment names in one repository; use next offset for more matches.",inputSchema:{type:"object",properties:{path:{type:"string"},query:{type:"string"},offset:{type:"integer"}},required:["path","query"],additionalProperties:false}},
 {name:"read_entry",description:"Read a message or attachment metadata by UUID. Read only.",inputSchema:{type:"object",properties:{path:{type:"string"},id:{type:"string"}},required:["path","id"],additionalProperties:false}},
 {name:"read_attachment",description:"Read a bounded attachment range by entry UUID. UTF-8 or base64. Read only.",inputSchema:{type:"object",properties:{path:{type:"string"},id:{type:"string"},offset:{type:"integer"},length:{type:"integer"},encoding:{enum:["utf8","base64"],type:"string"}},required:["path","id"],additionalProperties:false}}
].map(x=>Object.freeze({...x,annotations:Object.freeze({readOnlyHint:true,destructiveHint:false})})));
const extraRead=chatAgentTools.filter(t=>["read_visual","read_pdf","read_document","read_zip"].includes(t.name)).map(t=>Object.freeze({...t,annotations:Object.freeze({readOnlyHint:true,destructiveHint:false})}));
const scoped=t=>({...t,inputSchema:{...t.inputSchema,properties:{path:{type:"string"},...t.inputSchema.properties},required:["path",...t.inputSchema.required]}});
export const localToolsFor=(write=false,destructive=false)=>[...localAgentTools,...extraRead.map(scoped),...ragTools.map(scoped),...(write?chatFileTools.filter(t=>destructive||t.name==="create_attachment").map(scoped):[])];
const utf8=new TextDecoder();
const b64=bytes=>{let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s)};
export function createLocalAgentAPI({adapter,owner,valid=()=>true,record=()=>{},write=false,destructive=false,createPdf,readPdf}){
 if(typeof owner!=="string"||!owner)throw safeError("invalid_owner");
 const tools=localToolsFor(write&&typeof adapter.mutate==="function",destructive);let writeActions=0;
 function guard(){if(!valid())throw safeError("scope_expired")}
 async function json(p){guard();const x=await adapter.read(p,0,C.jsonBytes+1);guard();if(x.size>C.jsonBytes||x.bytes.length!==x.size)throw safeError("oversize_json");return JSON.parse(utf8.decode(x.bytes))}
 async function checkedPlacement(){
  return readPlacement({async getFileHandle(name){
   let value;try{value=await json([name])}catch(e){if(missing(e))throw new DOMException("Missing","NotFoundError");throw e}
   return {getFile:async()=>new Blob([JSON.stringify(value)])};
  }},owner);
 }
 async function physical(entry){
  let p=entry.storageOrigin==="study"?["cluster-study"]:[];
  for(const id of entry.storagePath){if(!repoId(id))throw safeError("invalid_path");p=[...p,R.directory,id];const r=await json([...p,R.manifest]);if(r.owner!==owner||r.id!==id||r.schema!==R.schema)throw safeError("owner_mismatch")}
  return p;
 }
 async function verified(path){
  guard();const m=await json([CORE.storage.manifest]);if(m.owner!==owner||m.schema!==CORE.schema)throw safeError("owner_mismatch");
  const ids=paths(path),index=await checkedPlacement();let p=[],parent=null;
  if(index){const byId=validatePlacementIndex(index);for(const id of ids){const entry=byId.get(id);if(!entry||entry.parentId!==parent)throw safeError("invalid_path");parent=id}if(parent!==null)p=await physical(byId.get(parent));}
  else for(const id of ids){p=[...p,R.directory,id];const r=await json([...p,R.manifest]);if(r.owner!==owner||r.id!==id||r.schema!==R.schema)throw safeError("owner_mismatch")}
  return {p,index,parent};
 }
 async function page(p,filter,offset=0){integer(offset,0,C.scanMax);let names;try{names=await adapter.list(p,C.scanMax)}catch(e){if(missing(e))names=[];else throw e}guard();const rows=names.filter(filter).sort((a,b)=>a.name.localeCompare(b.name));return {items:rows.slice(offset,offset+C.listMax),next:offset+C.listMax<rows.length?offset+C.listMax:null}}
 async function entry(p,id){if(typeof id!=="string"||!uuid.test(id))throw safeError("invalid_id");const e=await json([...p,W.entries,id+".json"]);if(e.id!==id||e.schema!==W.schema||!Object.values(W.kinds).includes(e.kind))throw safeError("invalid_entry");return {id:e.id,kind:e.kind,createdAt:e.createdAt,pinned:!!e.pinned,...(e.kind===W.kinds.text?{text:String(e.text||"")}:{name:String(e.name||""),mime:String(e.mime||""),size:e.size})}}
 async function call(name,args={}){
  const started=performance.now();let bytes=0,ok=false;try{
   if(!tools.some(t=>t.name===name)||!args||Array.isArray(args)||typeof args!=="object")throw safeError("invalid_operation");
   const spec=tools.find(t=>t.name===name);if(Object.keys(args).some(k=>!Object.hasOwn(spec.inputSchema.properties,k))||spec.inputSchema.required.some(k=>!Object.hasOwn(args,k)))throw safeError("invalid_argument");const {p,index,parent}=await verified(args.path);let value;
   if(isRagTool(name)){if(!p.length)throw safeError("repository_required");const e=await entry(p,args.id);if(e.kind!==W.kinds.file||!isRagText(e))throw safeError("unsupported_attachment");const source=createRagSource({size:e.size,guard,read:async(offset,length)=>{const r=await adapter.read([...p,R.files,e.id],offset,length);bytes+=r.bytes.length;return r}});value={id:e.id,name:e.name,...await callRag(name,source,args)};guard();ok=true;return value}
   if(extraRead.some(t=>t.name===name)||chatFileTools.some(t=>t.name===name)){if(!p.length)throw safeError("repository_required");const {path:_,...payload}=args;const ids=new Set();if(payload.id!==undefined)ids.add(payload.id);if(Array.isArray(payload.entries)){if(payload.entries.length>C.zipEntries)throw safeError("archive_limit");for(const e of payload.entries)if(e?.source_id!==undefined)ids.add(e.source_id)}const rows=[];for(const id of ids)rows.push(await entry(p,id));const isWrite=chatFileTools.some(t=>t.name===name);if(isWrite&&++writeActions>C.scanMax)throw safeError("file_action_limit");const api=createChatAgentAPI({rows,readAttachment:async r=>{const b=await adapter.read([...p,R.files,r.id],0,Math.min(C.documentReadBytes+1,r.size+1));if(b.size!==r.size||b.bytes.length!==b.size)throw safeError("attachment_size_mismatch");return new Blob([b.bytes],{type:r.mime})},readPdf,createPdf,mutate:request=>adapter.mutate(p,request),canWrite:()=>write&&valid()&&(!isWrite||name==="create_attachment"||destructive),valid,record:()=>{}});value=await api.call(name,payload);guard();ok=true;return value}
   if(name==="list_repositories"){
    const offset=integer(args.offset??0,0,C.scanMax),items=[];
    if(index){
     const children=index.entries.filter(e=>e.parentId===parent);if(children.length>C.scanMax)throw safeError("scan_limit");
     for(const e of children.slice(offset,offset+C.listMax)){const m=await json([...(await physical(e)),R.manifest]);items.push({id:m.id,name:m.name,description:m.description,updatedAt:m.updatedAt,path:[args.path,m.id].filter(Boolean).join("/")})}
     value={items,next:offset+C.listMax<children.length?offset+C.listMax:null};
    }else{
     const pg=await page([...p,R.directory],x=>x.kind==="directory"&&repoId(x.name),offset);
     for(const x of pg.items){const m=await json([...p,R.directory,x.name,R.manifest]);if(m.owner!==owner||m.id!==x.name||m.schema!==R.schema)throw safeError("owner_mismatch");items.push({id:m.id,name:m.name,description:m.description,updatedAt:m.updatedAt,path:[args.path,m.id].filter(Boolean).join("/")})}
     value={items,next:pg.next};
    }
   }
   else{if(!p.length)throw safeError("repository_required");if(name==="list_entries"){const pg=await page([...p,W.entries],x=>x.kind==="file"&&x.name.endsWith(".json")&&uuid.test(x.name.slice(0,-5)),args.offset);const items=[];for(const x of pg.items){const {text,...meta}=await entry(p,x.name.slice(0,-5));items.push(meta)}value={items,next:pg.next}}
    else if(name==="search_entries"){if(typeof args.query!=="string"||!args.query.trim()||args.query.length>C.searchChars)throw safeError("invalid_query");const q=args.query.trim().toLocaleLowerCase(),start=integer(args.offset??0,0,C.scanMax);let names;try{names=await adapter.list([...p,W.entries],C.scanMax)}catch(e){if(missing(e))names=[];else throw e}names=names.filter(x=>x.kind==="file"&&x.name.endsWith(".json")&&uuid.test(x.name.slice(0,-5))).sort((a,b)=>a.name.localeCompare(b.name));const items=[];let i=start;for(;i<names.length&&i<start+C.searchScan&&items.length<C.searchPage;i++){const e=await entry(p,names[i].name.slice(0,-5)),s=e.text??e.name??"";if(s.toLocaleLowerCase().includes(q)){const at=s.toLocaleLowerCase().indexOf(q);items.push({id:e.id,kind:e.kind,createdAt:e.createdAt,excerpt:s.slice(Math.max(0,at-80),at+q.length+80)})}}value={items,next:i<names.length?i:null}}
    else if(name==="read_entry")value=await entry(p,args.id);
    else{const e=await entry(p,args.id);if(e.kind!==W.kinds.file)throw safeError("not_attachment");const offset=integer(args.offset??0,0,Number.MAX_SAFE_INTEGER),length=integer(args.length??C.readBytes,1,C.readBytes),encoding=args.encoding??"base64";if(!["base64","utf8"].includes(encoding))throw safeError("invalid_encoding");const r=await adapter.read([...p,R.files,e.id],offset,length);bytes=r.bytes.length;value={id:e.id,offset,size:r.size,next:offset+bytes<r.size?offset+bytes:null,encoding,data:encoding==="utf8"?utf8.decode(r.bytes):b64(r.bytes)}}}
   guard();ok=true;return value
  }finally{const durationMs=Math.round(performance.now()-started);record("storage","ai_local_read",{operation:tools.some(t=>t.name===name)?name:"invalid",ok,durationMs,bytes,...(durationMs>0&&bytes>0?{KBps:bytes/1024*1000/durationMs}:{})})}
 }
 return Object.freeze({call,tools:Object.freeze(tools)});
}
export function browserLocalAdapter(root){
 async function dir(parts){let d=root;for(const p of parts)d=await d.getDirectoryHandle(p);return d}
 return {async list(parts,max){const out=[];for await(const [name,h] of (await dir(parts)).entries()){if(out.length>=max)throw safeError("scan_limit");out.push({name,kind:h.kind})}return out},async read(parts,offset,length){const h=await (await dir(parts.slice(0,-1))).getFileHandle(parts.at(-1)),f=await h.getFile();return {size:f.size,version:String(f.lastModified)+":"+f.size,bytes:new Uint8Array(await f.slice(offset,offset+length).arrayBuffer())}}}
}
