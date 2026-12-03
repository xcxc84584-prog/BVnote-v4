import {CORE} from "../linkcore.js";
import {bounded} from "./agent-storage.js";
const C=CORE.agentAPI.ai;
const result=(error,status)=>Response.json(error?{error}:{ok:true,model:C.model},{status,headers:{"Cache-Control":"no-store"}});
export async function verifyAiKey(req,fetcher=fetch){
 let key;
 try{const b=JSON.parse(new TextDecoder().decode(await bounded(req.body,C.requestMax)));if(b.profile!==C.profile||typeof b.key!=="string"||!/^sk-[A-Za-z0-9_-]+$/.test(b.key)||b.key.length>C.keyMax)return result("invalid_key",400);key=b.key}catch{return result("invalid_request",400)}
 try{const response=await fetcher(C.modelsUrl+encodeURIComponent(C.model),{headers:{Authorization:"Bearer "+key},redirect:"error",signal:AbortSignal.timeout(C.timeoutMs)});await response.body?.cancel();return response.ok?result(null,200):result("model_access_failed",422)}catch{return result("provider_unavailable",502)}
}
