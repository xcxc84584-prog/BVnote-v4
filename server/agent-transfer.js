import {CORE} from "../linkcore.js";
import {readTransferSettings,effectiveTransferLimit,paceCloudTransfer} from "./agent-transfer-settings.js";
import {accessToken,seal,open} from "./drive-oauth.js";
import {bounded,encode64,nameOK,idOK,withinRoot,validateGrant} from "./agent-storage.js";
const A=CORE.agentAPI,D=CORE.agentStorage;
const enc=new TextEncoder(),dec=new TextDecoder();
const error=(code,status=400)=>Object.assign(new Error(code),{status});
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const b64url=b=>encode64(b).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const fileFields="id,name,mimeType,size,modifiedTime,version,parents,trashed";
const filePath=id=>"/files/"+encodeURIComponent(id);
export function sessionURL(value){try{const u=new URL(value);const base=new URL(A.uploadPath);if(u.origin!==base.origin||u.username||u.password||u.hash||!new RegExp("^"+base.pathname+"/files(?:/[A-Za-z0-9_-]+)?$").test(u.pathname)||!u.searchParams.get("upload_id"))throw Error();return u.href}catch{throw error("invalid_upload_session")}}
export function uploadOffset(range,total){if(!range)return 0;const m=/^bytes=0-(\d+)$/.exec(range);if(!m||!integer(Number(m[1])+1,1,total))throw error("invalid_provider_range",502);return Number(m[1])+1}
export function chunkRange(offset,length,total){if(!integer(total,1,A.allowallMaxBytes)||!integer(offset,0,total-1)||!integer(length,1,A.chunkBytes)||offset+length>total||offset%A.chunkAlignment!==0||(offset+length<total&&length%A.chunkAlignment!==0))throw error("invalid_chunk");return "bytes "+offset+"-"+(offset+length-1)+"/"+total}
function decodeChunk(s){if(typeof s!=="string"||s.length>Math.ceil(A.chunkBytes/3)*4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s))throw error("invalid_content");const b=Uint8Array.from(atob(s),x=>x.charCodeAt(0));if(b.length>A.chunkBytes)throw error("too_large",413);return b}
export async function handleTransfer(req,env,sql,c,op,{fetcher=fetch,refresh=accessToken,repositoryOwner=false}={}){
 const start=Date.now(),trace=crypto.randomUUID();let status=500,bytesIn=0,bytesOut=0,calls=0,chainId=trace,requestId=null;const reply=(v,s=200)=>{status=s;return Response.json({ok:s<400,trace,...v},{status:s,headers:{"Cache-Control":"no-store"}})};
 try{
  if(req.method!=="POST")throw error("method_not_allowed",405);
  if(!Object.hasOwn(A.operations,op)||!(repositoryOwner?c.scope===CORE.storageProvider.cloud.bindingScope:validateGrant(c))||!c.permissions.includes(A.operations[op])||!idOK(c.folder))throw error("forbidden",403);
  const raw=await bounded(req.body,Math.ceil(A.chunkBytes/3)*4+A.maxBodyBytes);let b;try{b=JSON.parse(dec.decode(raw))}catch{throw error("invalid_json")}if(!b||typeof b!=="object"||Array.isArray(b))throw error("invalid_request");if(typeof b.chainId==="string"&&/^[0-9a-f-]{36}$/i.test(b.chainId))chainId=b.chainId;if(repositoryOwner&&typeof b.requestId==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.requestId))requestId=b.requestId;
  const [binding]=await sql`SELECT b.folder_id,u.transfer_throughput_mib,u.transfer_limit_mib,u.transfer_revision FROM cn_drive_bindings b JOIN cn_drive_credentials c ON c.owner=b.owner JOIN cn_users u ON u.id=b.owner WHERE b.owner=${c.sub} AND b.scope=${c.scope}`;if(!binding||binding.folder_id!==c.folder)throw error("binding_changed",409);
  const limit=effectiveTransferLimit(readTransferSettings(binding),c);
  const access=await refresh(env,sql,c.sub),signal=AbortSignal.timeout(A.timeoutMs);
  async function provider(url,opts={}){if(++calls>A.requestBudget)throw error("request_budget",429);return fetcher(url,{...opts,signal,redirect:"manual",headers:{Authorization:"Bearer "+access,...opts.headers}})}
  async function requireOK(r){if(r.ok)return;await r.body?.cancel();throw error(r.status===404?"not_found":r.status===401?"reauthorize":r.status===429?"provider_rate_limit":"provider_error",r.status===404?404:r.status===401?409:r.status===429?429:r.status===403?403:502)}
  async function metadata(id){const r=await provider(D.driveApi+filePath(id)+"?fields="+encodeURIComponent(fileFields));await requireOK(r);return JSON.parse(dec.decode(await bounded(r.body,A.maxBodyBytes)))}
  const check=(id,opts)=>withinRoot(metadata,id,c.folder,opts);
  const ownerKey=JSON.stringify([repositoryOwner?"repository-upload-v1":"agent-upload-v1",c.sub,c.scope,c.folder]);
  if(op==="download_chunk"){
   const f=await check(b.id,{allowRoot:false});const size=Number(f.size);if(f.mimeType.startsWith("application/vnd.google-apps.")||!integer(size,0,limit))throw error("unsupported_or_large_file",413);if(!integer(b.offset,0,size))throw error("invalid_offset");if(typeof f.version!=="string"&&typeof f.version!=="number")throw error("version_unavailable",502);if(b.version!==undefined&&String(b.version)!==String(f.version))throw error("version_conflict",409);if(b.offset>0&&b.version===undefined)throw error("version_required",409);
   if(b.offset===size)return reply({id:f.id,version:f.version,total:size,offset:b.offset,nextOffset:size,done:true,content:""});
   const length=b.length??A.chunkBytes;if(!integer(length,1,A.chunkBytes))throw error("invalid_length");const end=Math.min(size,b.offset+length)-1;
   await paceCloudTransfer(sql,c.sub,end-b.offset+1);const r=await provider(D.driveApi+filePath(f.id)+"?alt=media",{headers:{Range:"bytes="+b.offset+"-"+end}});await requireOK(r);
   if(r.status!==206||r.headers.get("Content-Range")!=="bytes "+b.offset+"-"+end+"/"+size){await r.body?.cancel();throw error("range_not_honored",502)}
   const data=await bounded(r.body,A.chunkBytes);if(data.length!==end-b.offset+1)throw error("incomplete_chunk",502);const after=await check(f.id,{allowRoot:false});if(String(after.version)!==String(f.version)||Number(after.size)!==size||after.mimeType!==f.mimeType)throw error("version_conflict",409);bytesOut=data.length;return reply({id:f.id,version:f.version,total:size,offset:b.offset,nextOffset:end+1,done:end+1===size,encoding:"base64",content:encode64(data)})
  }
  if(op==="upload_start"){
   if(!integer(b.total,1,limit)||!nameOK(b.name))throw error("invalid_upload");const parent=b.parentId??c.folder;await check(parent,{folder:true});
   if(repositoryOwner&&b.id!==undefined){const f=await check(b.id,{allowRoot:false});if(f.mimeType.startsWith("application/vnd.google-apps.")||!f.parents?.includes(parent)||b.version===undefined||f.version==null||String(b.version)!==String(f.version))throw error("version_conflict",409)}
   if(repositoryOwner&&b.id===undefined){const q=new URLSearchParams({q:"\u0027"+parent+"\u0027 in parents and trashed = false and name = \u0027"+b.name.replace(/\\/g,"\\\\").replace(/\u0027/g,"\\\u0027")+"\u0027",fields:"files(id),nextPageToken",pageSize:"1"});const found=await provider(D.driveApi+"/files?"+q);await requireOK(found);const data=JSON.parse(dec.decode(await bounded(found.body,A.maxBodyBytes)));if(data.files?.length||data.nextPageToken)throw error("storage_conflict",409)}
   const updating=repositoryOwner&&b.id!==undefined;
   const r=await provider(A.uploadPath+(updating?filePath(b.id):"/files")+"?uploadType=resumable&fields="+encodeURIComponent(fileFields),{method:updating?"PATCH":"POST",headers:{"Content-Type":"application/json","X-Upload-Content-Type":"application/octet-stream","X-Upload-Content-Length":String(b.total)},body:JSON.stringify(updating?{}:{name:b.name,parents:[parent],mimeType:"application/octet-stream"})});await requireOK(r);const url=sessionURL(r.headers.get("Location"));await r.body?.cancel();
   const session=await seal(env,ownerKey,JSON.stringify({url,parent,...(updating?{id:b.id,version:b.version}:{}),total:b.total,expires:Date.now()+A.uploadSessionSeconds*1000}));return reply({session,total:b.total,nextOffset:0,chunkBytes:A.chunkBytes},201)
  }
  if(op==="upload_status"||op==="upload_chunk"){
   if(typeof b.session!=="string"||b.session.length>8192)throw error("invalid_upload_session");let ticket;try{ticket=JSON.parse(await open(env,ownerKey,b.session))}catch{throw error("invalid_upload_session",403)}if(!ticket||!integer(ticket.total,1,limit)||ticket.expires<=Date.now())throw error("upload_expired",409);const url=sessionURL(ticket.url);await check(ticket.parent,{folder:true});if(ticket.id){const target=await check(ticket.id,{allowRoot:false});if(!target.parents?.includes(ticket.parent)||String(target.version)!==String(ticket.version))throw error("version_conflict",409)}
   let data=new Uint8Array(),range="bytes */"+ticket.total;if(op==="upload_chunk"){data=decodeChunk(b.content);range=chunkRange(b.offset,data.length,ticket.total);bytesIn=data.length}
   if(op==="upload_chunk"){const probe=await provider(url,{method:"PUT",headers:{"Content-Type":"application/octet-stream","Content-Range":"bytes */"+ticket.total},body:new Uint8Array()});if(probe.status===308){const expectedOffset=uploadOffset(probe.headers.get("Range"),ticket.total);await probe.body?.cancel();if(expectedOffset!==b.offset)return reply({error:"offset_conflict",total:ticket.total,nextOffset:expectedOffset,done:false},409)}else{if(probe.ok){const file=JSON.parse(dec.decode(await bounded(probe.body,A.maxBodyBytes)));if(!idOK(file.id)||(ticket.id&&ticket.id!==file.id)||!file.parents?.includes(ticket.parent)||Number(file.size)!==ticket.total)throw error("invalid_completed_upload",502);await check(file.id,{allowRoot:false});return reply({total:ticket.total,nextOffset:ticket.total,done:true,file:{id:file.id,name:file.name,size:file.size,version:file.version}})}if(probe.status===404||probe.status===410){await probe.body?.cancel();throw error("upload_expired_or_completed",409)}await requireOK(probe)}}
   if(op==="upload_chunk")await paceCloudTransfer(sql,c.sub,data.length);const r=await provider(url,{method:"PUT",headers:{"Content-Type":"application/octet-stream","Content-Range":range},body:data});
   if(r.status===308){const nextOffset=uploadOffset(r.headers.get("Range"),ticket.total);await r.body?.cancel();return reply({total:ticket.total,nextOffset,done:false})}
   if(r.status===404||r.status===410){await r.body?.cancel();throw error("upload_expired_or_completed",409)}await requireOK(r);
   const file=JSON.parse(dec.decode(await bounded(r.body,A.maxBodyBytes)));if(!idOK(file.id)||(ticket.id&&ticket.id!==file.id)||!file.parents?.includes(ticket.parent)||Number(file.size)!==ticket.total)throw error("invalid_completed_upload",502);await check(file.id,{allowRoot:false});return reply({total:ticket.total,nextOffset:ticket.total,done:true,file:{id:file.id,name:file.name,size:file.size,version:file.version}})
  }
  throw error("unknown_operation",404)
 }catch(e){const code=e.status?e.message:e.message==="reauthorize"?"reauthorize":e.name==="TimeoutError"?"timeout":"server_error";return reply({error:code},e.status||(code==="reauthorize"?409:code==="timeout"?504:500))}finally{const durationMs=Date.now()-start;console.info(repositoryOwner?"repository_transfer_http":"agent_transfer_http",{trace,chainId,requestId,operation:op,status,durationMs,bytesIn,bytesOut,providerCalls:calls,...(durationMs>0?{KBps:Math.round((bytesIn+bytesOut)/1024*1000/durationMs)}:{})})}
}
