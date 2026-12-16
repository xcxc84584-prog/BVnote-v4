import {CORE} from "../linkcore.js";
import {handleAgentStorage,idOK,bounded} from "./agent-storage.js";
import {handleDriveChanges} from "./drive-changes.js";
import {handleCloudCommit} from "./cloud-commit.js";
import {handleTransfer} from "./agent-transfer.js";
import {handleTSACCapabilities} from "./tsac-capabilities.js";
import {accessToken} from "./drive-oauth.js";
const C=CORE.storageProvider.cloud,A=CORE.agentAPI,M=CORE.storageProvider.manualTransfer;const manual=()=>M.enabled||CORE.storageProvider.localCommit.enabled;
const fail=(error,status)=>Response.json({ok:false,error,trace:crypto.randomUUID()},{status,headers:{"Cache-Control":"no-store"}});
// Only called from the authenticated owner route; never accept scope, owner or permissions from request body.
export async function handleRepositoryStorage(req,env,sql,owner,options={}){
 if(req.method!=="POST")return fail("method_not_allowed",405);
 if(!owner||!["user","drive"].includes(owner.role)||typeof owner.sub!=="string"||!owner.sub)return fail("unauthorized",401);
 const op=new URL(req.url).pathname.slice(C.basePath.length+1);
 if(op!=="move_repository"&&op!==M.route&&op!=="batch"&&op!==CORE.storageProvider.cloudCommit.route&&op!==CORE.storageProvider.sync.route&&!Object.hasOwn(A.operations,op))return fail("unknown_operation",404);
 const [binding]=await sql`SELECT b.folder_id FROM cn_drive_bindings b JOIN cn_drive_credentials c ON c.owner=b.owner WHERE b.owner=${owner.sub} AND b.scope=${C.bindingScope}`;
 if(!idOK(binding?.folder_id))return fail("reauthorize",409);
 const c={sub:owner.sub,scope:C.bindingScope,folder:binding.folder_id,permissions:A.permissions};
 const opts={...options,repositoryOwner:true};
 if(op===M.route)return handleTSACCapabilities(sql,c);
 if(op===CORE.storageProvider.sync.route)return manual()?handleDriveChanges(req,env,sql,c,opts):fail("commit_disabled",409);
 if(op==="batch")return handleReadBatch(req,env,sql,c,opts);
 if(op===CORE.storageProvider.cloudCommit.route)return manual()?handleCloudCommit(req,env,sql,c,opts):fail("commit_disabled",409);
 return A.transferOperations.includes(op)?handleTransfer(req,env,sql,c,op,opts):handleAgentStorage(req,env,sql,c,opts);
}

// Reuse the existing owner-bound authorization, scope checks and content integrity validation for each read.
export async function handleReadBatch(req,env,sql,c,opts){
 const config=CORE.storageProvider.io;let body;
 try{body=JSON.parse(new TextDecoder().decode(await bounded(req.body,A.maxBodyBytes)))}catch(e){return fail(e.status===413?"too_large":"invalid_request",e.status===413?413:400)}
 const requests=body?.requests;
 if(!Array.isArray(requests)||!requests.length||requests.length>config.batchMax||requests.some(r=>!r||!config.batchOperations.includes(r.op)||!r.body||typeof r.body!=="object"||Array.isArray(r.body)))return fail("invalid_batch",400);
 let access;const refresh=(env,sql,owner)=>{if(owner!==c.sub)throw Error("unauthorized");return access??=Promise.resolve().then(()=>(opts.refresh??accessToken)(env,sql,owner))};
 const results=await Promise.all(requests.map(async r=>{try{const url=new URL(req.url);url.pathname=C.basePath+"/"+r.op;const child=new Request(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...r.body,chainId:body.chainId,requestId:crypto.randomUUID()})});const response=await handleAgentStorage(child,env,sql,c,{...opts,refresh});return {status:response.status,data:await response.json()}}catch{return {status:500,data:{ok:false,error:"server_error"}}}}));
 return Response.json({ok:true,trace:crypto.randomUUID(),results},{headers:{"Cache-Control":"no-store"}});
}
