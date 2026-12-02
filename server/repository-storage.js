import {CORE} from "../linkcore.js";
import {handleAgentStorage,idOK} from "./agent-storage.js";
import {handleTransfer} from "./agent-transfer.js";
const C=CORE.storageProvider.cloud,A=CORE.agentAPI;
const fail=(error,status)=>Response.json({ok:false,error,trace:crypto.randomUUID()},{status,headers:{"Cache-Control":"no-store"}});
// Only called from the authenticated owner route; never accept scope, owner or permissions from request body.
export async function handleRepositoryStorage(req,env,sql,owner,options={}){
 if(req.method!=="POST")return fail("method_not_allowed",405);
 if(!owner||!["user","drive"].includes(owner.role)||typeof owner.sub!=="string"||!owner.sub)return fail("unauthorized",401);
 const op=new URL(req.url).pathname.slice(C.basePath.length+1);
 if(!Object.hasOwn(A.operations,op))return fail("unknown_operation",404);
 const [binding]=await sql`SELECT b.folder_id FROM cn_drive_bindings b JOIN cn_drive_credentials c ON c.owner=b.owner WHERE b.owner=${owner.sub} AND b.scope=${C.bindingScope}`;
 if(!idOK(binding?.folder_id))return fail("reauthorize",409);
 const c={sub:owner.sub,scope:C.bindingScope,folder:binding.folder_id,permissions:A.permissions};
 const opts={...options,repositoryOwner:true};
 return A.transferOperations.includes(op)?handleTransfer(req,env,sql,c,op,opts):handleAgentStorage(req,env,sql,c,opts);
}
