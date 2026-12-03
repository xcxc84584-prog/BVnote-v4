import {transportCause} from "./ai-agent-transport.js";
import {CORE} from "../linkcore.js";
import {bounded} from "./agent-storage.js";
const C=CORE.agentAPI.ai;
// Never return or log upstream message, body, parameter, headers or arbitrary error codes.
const known=Object.freeze(["invalid_api_key","invalid_authentication","authentication_error","permission_denied","insufficient_permissions","model_not_found","insufficient_quota","billing_hard_limit_reached","billing_not_active","spend_limit_reached","rate_limit_exceeded","server_is_overloaded","invalid_request_error","organization_verification_required","project_not_found","account_deactivated","api_key_expired","api_key_revoked","unsupported_country_region_territory"]);
export function classifyProvider(status,code,stage){
 const c=known.includes(code)?code:null;
 let error=status===401?"key_rejected":status===403?"permission_denied":status===404?"model_unavailable":status===429?"rate_limit":status>=500?"provider_unavailable":"provider_request";
 if(["invalid_api_key","invalid_authentication","authentication_error","api_key_expired","api_key_revoked"].includes(c))error="key_rejected";
 else if(["insufficient_quota","billing_hard_limit_reached","billing_not_active","spend_limit_reached"].includes(c))error="billing_quota";
 else if(c==="model_not_found")error="model_unavailable";
 else if(c==="organization_verification_required")error="organization_verification";
 else if(c==="account_deactivated")error="account_disabled";
 else if(c==="project_not_found")error="project_unavailable";
 else if(c==="unsupported_country_region_territory")error="region_restricted";
 else if(c==="permission_denied"||c==="insufficient_permissions")error="permission_denied";
 else if(c==="rate_limit_exceeded")error="rate_limit";
 if(error==="permission_denied"&&stage==="model")error="model_permission";
 return {error,source:"openai",stage,upstreamStatus:status,...(c?{providerCode:c}:{})};
}
export function agentReply(value,status=200){return Response.json(value,{status,headers:{"Cache-Control":"no-store"}})}
export async function providerFailure(response,stage){
 let raw=null;try{const parsed=JSON.parse(new TextDecoder().decode(await bounded(response.body,C.diagnosticBodyBytes)));raw=known.includes(parsed?.error?.code)?parsed.error.code:parsed?.error?.type}catch{}
 const d=classifyProvider(response.status,raw,stage);
 const status=d.error==="rate_limit"||d.error==="billing_quota"?429:response.status>=500?502:422;
 return agentReply(d,status);
}
export function transportFailure(error,stage,deadline){const cause=transportCause(error,deadline);return agentReply({error:cause==="deadline"?"provider_timeout":"provider_unavailable",source:"worker",stage,cause},502)}
export function validAiKey(key){return typeof key==="string"&&key.length<=C.keyMax&&/^sk-[A-Za-z0-9_-]+$/.test(key)}
