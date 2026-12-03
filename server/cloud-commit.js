import {CORE} from "../linkcore.js";
import {bounded} from "./agent-storage.js";
import {createCommitReceipts} from "./commit-receipts.js";
import {createTextCommitAdapter} from "./text-commit-adapter.js";
import {commitReason,commitErrorReason} from "../commit-diagnostics.js";
const C=CORE.storageProvider.cloudCommit,A=CORE.agentAPI;
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
async function digest(value){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(value)))),b=>b.toString(16).padStart(2,"0")).join("")}
export async function executeCommit({batchId,commands,receipts,adapter}){
 const results=[];let blocked=false;
 for(const cmd of commands){const result={operationId:cmd.operationId,status:"deferred"};results.push(result);if(blocked)continue;
  const stop=(status,reason)=>{result.status=status;result.reason=commitReason(reason);blocked=true};
  if(!adapter.supports(cmd)){stop("unsupported","unsupported_command");continue}
  let ready=true;for(const dep of cmd.dependencies)if(!await receipts.dependency(dep)){ready=false;break}
  if(!ready){stop("dependency","dependency_missing");continue}
  let claimed;try{claimed=await receipts.claim(cmd,batchId,await digest(cmd))}catch{stop("retry","receipt_claim_failed");continue}
  if(claimed.state==="ack"){result.status="ack";result.version=claimed.version;continue}
  // An attachment commit is only a read-only proof of an already uploaded file.
  // Unlike a message CREATE, an interrupted applying attachment receipt can be
  // recovered without repeating a provider mutation. The original digest was checked by claim.
  if((claimed.state==="applying"||claimed.state==="uncertain")&&cmd.kind==="attachments"&&adapter.reconcileAttachment&&receipts.recoverAttachment){
   try{const version=await adapter.reconcileAttachment(cmd);if(version!==cmd.payload.version){stop("uncertain","receipt_recovery_mismatch");continue}
    if(await receipts.recoverAttachment(cmd,version)){result.status="ack";result.version=version;continue}
    stop("uncertain","receipt_recovery_failed");continue
   }catch(e){stop("uncertain",commitErrorReason(e));continue}
  }
  // Read-only proof can ACK an interrupted message CREATE but never replay it.
  if((claimed.state==="applying"||claimed.state==="uncertain")&&cmd.kind==="messages"&&adapter.reconcileMessage&&receipts.recoverMessage){
   try{const version=await adapter.reconcileMessage(cmd);if(typeof version!=="string"||!version){stop("uncertain","receipt_recovery_mismatch");continue}if(await receipts.recoverMessage(cmd,version)){result.status="ack";result.version=version;continue}stop("uncertain","receipt_recovery_failed");continue}catch(e){stop("uncertain",commitErrorReason(e));continue}
  }
  if(claimed.state==="uncertain"&&adapter.reconcile&&receipts.recover){try{const version=await adapter.reconcile(cmd);if(typeof version==="string"&&version&&await receipts.recover(cmd.operationId,version)){result.status="ack";result.version=version;continue}stop("uncertain","receipt_recovery_mismatch");continue}catch(e){stop("uncertain",commitErrorReason(e));continue}}
  if(claimed.state!=="new"){stop(claimed.state==="conflict"?"conflict":"uncertain",claimed.state==="conflict"?"receipt_digest_conflict":claimed.state==="applying"?"receipt_applying":"receipt_recovery_failed");continue}
  let version;try{version=await adapter.apply(cmd);if(typeof version!=="string"||!version)throw Error("missing_cloud_version")}
  catch(e){try{await receipts.uncertain(cmd.operationId)}catch{}stop("uncertain",commitErrorReason(e));continue}
  try{await receipts.complete(cmd.operationId,version);result.status="ack";result.version=version}
  catch{try{await receipts.uncertain(cmd.operationId)}catch{}stop("uncertain","receipt_write_failed")}
 }
 return results;
}
export async function handleCloudCommit(req,env,sql,c,opts={}){
 const started=Date.now(),trace=crypto.randomUUID();let body,results=[],ok=false;try{try{body=JSON.parse(new TextDecoder().decode(await bounded(req.body,A.maxBodyBytes)))}catch(e){return reply({ok:false,error:e.status===413?"too_large":"invalid_request"},e.status===413?413:400)}
 const commands=body?.commands,scope=JSON.stringify([c.sub,CORE.storageProvider.providers.cloud,c.folder]);
 if(!uuid(body?.batchId)||!Array.isArray(commands)||!commands.length||commands.length>C.maxCommands||new Set(commands.map(x=>x?.operationId)).size!==commands.length||commands.some(x=>!x||!uuid(x.operationId)||x.scope!==scope||!["control","data"].includes(x.channel)||!Array.isArray(x.dependencies)||x.dependencies.length>CORE.storageProvider.localCommit.maxOperations||x.dependencies.some(d=>!uuid(d)||d===x.operationId)||!Array.isArray(x.sourceOperationIds)||!x.sourceOperationIds.includes(x.operationId)||x.sourceOperationIds.some(d=>!uuid(d))||x.sourceOperationIds.length>CORE.storageProvider.localCommit.maxOperations))return reply({ok:false,error:"invalid_commit_batch"},400);
 const receipts=createCommitReceipts(sql,c.sub,c.folder),adapter=createTextCommitAdapter(req,env,sql,c,{...opts,receipts,chainId:uuid(body.chainId)?body.chainId:null});
 results=await executeCommit({batchId:body.batchId,commands,receipts,adapter});ok=true;return reply({ok:true,trace,batchId:body.batchId,results})
 }catch{return reply({ok:false,trace,error:"commit_unavailable"},503)}finally{console.info("repository_cloud_commit",{trace,chainId:uuid(body?.chainId)?body.chainId:null,requestId:uuid(body?.requestId)?body.requestId:null,blocked:results.find(x=>x.reason)?.reason??null,batchId:uuid(body?.batchId)?body.batchId:null,ok,count:results.length,ackCount:results.filter(x=>x.status==="ack").length,durationMs:Date.now()-started})}
}
