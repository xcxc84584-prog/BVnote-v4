import {workerFetch,requestDeadline} from "./ai-agent-transport.js";
import {CORE} from "../linkcore.js";
import {bounded} from "./agent-storage.js";
import {agentReply,providerFailure,transportFailure,validAiKey} from "./ai-agent-errors.js";
const C=CORE.agentAPI.ai;
export async function verifyAiKey(req,fetcher=workerFetch){
 let b;try{b=JSON.parse(new TextDecoder().decode(await bounded(req.body,C.requestMax)))}catch{return agentReply({error:"invalid_request",source:"worker",stage:"verify"},400)}
 if(b?.profile!==C.profile||!["model","response"].includes(b.mode??"model"))return agentReply({error:"invalid_request",source:"worker",stage:"verify"},400);
 if(!validAiKey(b.key))return agentReply({error:"invalid_key",source:"worker",stage:"verify"},400);
 const mode=b.mode??"model";let deadline;
 try{deadline=requestDeadline(req,mode==="response"?C.probeTimeoutMs:C.timeoutMs);
 const response=await fetcher(mode==="model"?C.modelsUrl+encodeURIComponent(C.model):C.responsesUrl,{
 method:mode==="model"?"GET":"POST",headers:{Authorization:"Bearer "+b.key,...(mode==="response"?{"Content-Type":"application/json"}:{})},redirect:"error",signal:deadline.signal,
 ...(mode==="response"?{body:JSON.stringify({model:C.model,input:"Reply only with OK.",store:false,reasoning:{effort:"none"},max_output_tokens:C.probeOutputTokens})}:{})
 });
 if(!response.ok)return await providerFailure(response,mode);
 // Validate provider JSON rather than trusting a proxy's generic HTTP 200 page.
 let result;try{result=JSON.parse(new TextDecoder().decode(await bounded(response.body,C.responseMaxBytes)))}catch{return agentReply({error:"invalid_response",source:"openai",stage:mode,upstreamStatus:response.status},502)}
 if(mode==="model"?result?.id!==C.model:result?.status!=="completed"||!Array.isArray(result.output)||!result.output.some(x=>x.type==="message"&&Array.isArray(x.content)&&x.content.some(c=>c.type==="output_text"&&typeof c.text==="string"&&c.text.trim())))return agentReply({error:"invalid_response",source:"openai",stage:mode,upstreamStatus:response.status},502);
 return agentReply({ok:true,model:C.model,mode});
 }catch(error){return transportFailure(error,mode,deadline)}finally{deadline?.close()}
}
