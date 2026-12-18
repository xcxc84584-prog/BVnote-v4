// FileSystemHandle-shaped compatibility surface. All state mutations go through the Linker.
import {MAX_FILE_BYTES} from "./file-contract.js";
const fail=(name,message=name)=>new DOMException(message,name);
const validName=n=>typeof n==="string"&&n.length>0&&n.length<=255&&n!=="."&&n!==".."&&!/[\\/\x00-\x1f\x7f]/.test(n);
function checkName(n){if(!validName(n))throw new TypeError("Invalid entry name")}
export function openVirtualFilesystem({link,identity,rootName="Pro Cloud Storage",id=()=>crypto.randomUUID(),locks=globalThis.navigator?.locks}){
 let active=true;const mutex=new Map();
 const call=(method,args={})=>{if(!active)throw fail("InvalidStateError");return link.request(method,args)};
 async function serial(key,run){
  if(locks)return locks.request("pro-fs:"+identity+":"+key,run);
  const previous=mutex.get(key)||Promise.resolve(),current=previous.catch(()=>{}).then(run);mutex.set(key,current);
  try{return await current}finally{if(mutex.get(key)===current)mutex.delete(key)}
 }
 async function children(parent){
  const seen=new Map(),cursors=new Set();let cursor=null;
  do{const page=await call("PRO.LIST",{parent,cursor});if(!Array.isArray(page.nodes))throw fail("DataError");
   for(const n of page.nodes){if(n.deleted||!n.metadata?.fsType)continue;if(seen.has(n.name)&&seen.get(n.name).id!==n.id)throw fail("InvalidModificationError","storage_conflict");seen.set(n.name,n)}
   cursor=page.cursor;if(cursor){if(cursors.has(cursor))throw fail("DataError","pagination_cycle");cursors.add(cursor)}
  }while(cursor);return [...seen.values()];
 }
 async function lookup(parent,name){return (await children(parent)).find(n=>n.name===name)}
 const toHandle=n=>n.metadata.fsType==="directory"?new Directory(n.id,n.name):new FileHandle(n.id,n.name);
 class Handle {
  constructor(id,name,kind){this.id=id;this.name=name;this.kind=kind}
  async isSameEntry(other){return other instanceof Handle&&other.identity===identity&&other.id===this.id&&other.kind===this.kind}
  get identity(){return identity}
  async queryPermission(){try{await call("PRO.AUTH");return "granted"}catch{return "denied"}}
  async requestPermission(){return this.queryPermission()}
  async current(){const n=await call("PRO.READ",{id:this.id});if(!n||n.deleted)throw fail("NotFoundError");if(n.metadata?.fsType!==this.kind)throw fail("TypeMismatchError");return n}
 }
 class Directory extends Handle {
  constructor(id,name){super(id,name,"directory")}
  async entry(name,kind,{create=false,exclusive=false,blob}={}){
   checkName(name);return serial(JSON.stringify([this.id,name]),async()=>{
    if(this.id!==null)await this.current();
    let n=await lookup(this.id,name);
    if(n&&exclusive)throw fail("InvalidModificationError","entry_exists");
    if(n&&n.metadata.fsType!==kind)throw fail("TypeMismatchError");
    if(!n){
     if(!create)throw fail("NotFoundError");
     const node={id:id(),parent:this.id,name,kind:kind==="directory"?"repository":"document",metadata:{fsType:kind},deleted:false};
     n=kind==="file"?await call("PRO.FILE_WRITE",{node,blob:blob??new Blob(),expectedRevision:0,type:"CREATE"}):await call("PRO.WRITE",{node,expectedRevision:0,type:"CREATE"});
    }
    return toHandle(n);
   })
  }
  getDirectoryHandle(name,options){return this.entry(name,"directory",options)}
  getFileHandle(name,options){return this.entry(name,"file",options)}
  async createExclusiveFile(name,data){return this.entry(name,"file",{create:true,exclusive:true,blob:new Blob([data])})}
  get directWriteMaxBytes(){return MAX_FILE_BYTES}
  async writeFileContent(name,data){const blob=data instanceof Blob?data:new Blob([data]);checkName(name);return serial(JSON.stringify([this.id,name]),async()=>{
   if(this.id!==null)await this.current();const existing=await lookup(this.id,name);
   if(existing&&existing.metadata.fsType!=="file")throw fail("TypeMismatchError");
   const n=existing??{id:id(),parent:this.id,name,kind:"document",metadata:{fsType:"file"},deleted:false};
   await call("PRO.FILE_WRITE",{node:n,blob,expectedRevision:existing?.revision??0,type:existing?"UPDATE":"CREATE"})
  })}
  async *entries(){if(this.id!==null)await this.current();for(const n of await children(this.id))yield [n.name,toHandle(n)]}
  async *keys(){for await(const [name] of this.entries())yield name}
  async *values(){for await(const [,entry] of this.entries())yield entry}
  [Symbol.asyncIterator](){return this.entries()}
  async removeEntry(name,{recursive=false}={}){
   checkName(name);return serial(JSON.stringify([this.id,name]),async()=>{
    const n=await lookup(this.id,name);if(!n)throw fail("NotFoundError");
    if(n.metadata.fsType==="directory"){
     const contents=await children(n.id);if(contents.length&&!recursive)throw fail("InvalidModificationError","directory_not_empty");
     const sub=toHandle(n);for(const child of contents)await sub.removeEntry(child.name,{recursive:true});
    }
    await call("PRO.WRITE",{node:{...n,deleted:true},expectedRevision:n.revision,type:"DELETE"});
   })
  }
  async moveRepository(name,target){
   checkName(name);if(!(target instanceof Directory)||target.id===this.id)throw fail("InvalidModificationError");
   const n=await lookup(this.id,name);if(!n||n.metadata.fsType!=="directory")throw fail("NotFoundError");
   if(await lookup(target.id,name))throw fail("InvalidModificationError","entry_exists");
   let parent=target.id;const seen=new Set();
   while(parent!==null){if(parent===n.id||seen.has(parent))throw fail("InvalidModificationError","cycle");seen.add(parent);const p=await call("PRO.READ",{id:parent});if(!p||p.deleted)throw fail("NotFoundError");parent=p.parent}
   await call("PRO.WRITE",{node:{...n,parent:target.id},expectedRevision:n.revision,type:"MOVE"});
  }
 }
 class FileHandle extends Handle{
  constructor(id,name){super(id,name,"file")}
  async getFile(options={}){const n=await this.current(),blob=await call("PRO.FILE_READ",{node:n,...options});if(options.expectedSize!==undefined&&blob.size!==options.expectedSize)throw fail("InvalidModificationError","attachment_size_mismatch");return new File([blob],n.name,{type:n.metadata.file.mime,lastModified:n.metadata.file.modified})}
  async createWritable({keepExistingData=false}={}){
   const n=await this.current(),initial=keepExistingData?await call("PRO.FILE_READ",{node:n}):new Blob([], {type:n.metadata.file.mime});let data=initial,position=0,state="open",queue=Promise.resolve();
   const check=size=>{if(!Number.isSafeInteger(size)||size<0)throw TypeError("Invalid size");if(size>MAX_FILE_BYTES)throw fail("QuotaExceededError")};
   const resize=size=>{check(size);if(size<data.size)data=data.slice(0,size,data.type);else if(size>data.size){const zero=new Uint8Array(Math.min(262144,size-data.size)),parts=[];for(let rest=size-data.size;rest>0;rest-=zero.length)parts.push(zero.subarray(0,Math.min(rest,zero.length)));data=new Blob([data,...parts],{type:data.type})}position=Math.min(position,size)};
   const enqueue=fn=>{if(state!=="open")return Promise.reject(fail("InvalidStateError"));const job=queue.then(fn);queue=job;return job};
   const seek=pos=>{check(pos);position=pos};
   return {seek:pos=>enqueue(()=>seek(pos)),truncate:size=>enqueue(()=>resize(size)),write:value=>enqueue(()=>{
    if(value&&typeof value==="object"&&!(value instanceof Blob)&&!(value instanceof ArrayBuffer)&&!ArrayBuffer.isView(value)){
     if(value.type==="seek")return seek(value.position);if(value.type==="truncate")return resize(value.size);
     if(value.type!=="write"||!Object.hasOwn(value,"data"))throw TypeError("Invalid write");
     if(value.position!==undefined)seek(value.position);value=value.data;
    }
    if(typeof value!=="string"&&!(value instanceof Blob)&&!(value instanceof ArrayBuffer)&&!ArrayBuffer.isView(value))throw TypeError("Invalid write");
    const chunk=new Blob([value]),pos=position,end=pos+chunk.size;check(end);if(pos>data.size)resize(pos);
    data=new Blob([data.slice(0,pos),chunk,data.slice(end)],{type:value instanceof Blob&&value.type?value.type:data.type});position=end;
   }),async close(){if(state!=="open")throw fail("InvalidStateError");state="closing";try{await queue;await call("PRO.FILE_WRITE",{node:n,blob:data,expectedRevision:n.revision,type:"UPDATE"});state="closed"}catch(e){state="failed";throw e}finally{data=new Blob()}},
   async abort(){if(state!=="open")throw fail("InvalidStateError");state="aborted";await queue.catch(()=>{});data=new Blob()}};
  }
 }
 return {root:new Directory(null,rootName),dispose(){active=false}};
}
