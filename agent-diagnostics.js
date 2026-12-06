import {CORE} from "./linkcore.js?v=0111";
const C=CORE.agentAPI.ai;
const version=v=>typeof v==="string"&&/^\d+\.\d+\.\d+$/.test(v)?v:null;
const workerId=v=>typeof v==="string"&&/^[a-f0-9-]{36}$/i.test(v)?v:null;
export function releaseMatch(body){return version(body?.version)===CORE.version}
export function releaseDiagnostic(body){return {frontend:CORE.version,backend:version(body?.version),workerVersion:workerId(body?.workerVersion)}}
const keys=Object.freeze({invalid_key:"aiDiagKeyFormat",invalid_request:"aiDiagRequest",unauthorized:"aiSignIn",key_rejected:"aiDiagKeyRejected",permission_denied:"aiDiagPermission",model_permission:"aiDiagModelPermission",model_unavailable:"aiDiagModelUnavailable",billing_quota:"aiDiagBilling",rate_limit:"aiRateLimit",provider_unavailable:"aiDiagProvider",provider_timeout:"aiDiagTimeout",provider_request:"aiDiagProviderRequest",organization_verification:"aiDiagOrganization",account_disabled:"aiDiagAccount",project_unavailable:"aiDiagProject",region_restricted:"aiDiagRegion",not_found:"aiDiagDeploy",invalid_response:"aiDiagResponse",model_access_failed:"aiDiagLegacy",network_error:"aiDiagNetwork",release_mismatch:"aiDiagRelease"});
const stages=["model","response","verify","login","chat"];
const codes=["invalid_api_key","invalid_authentication","authentication_error","permission_denied","insufficient_permissions","model_not_found","insufficient_quota","billing_hard_limit_reached","billing_not_active","spend_limit_reached","rate_limit_exceeded","server_is_overloaded","invalid_request_error","organization_verification_required","project_not_found","account_deactivated","api_key_expired","api_key_revoked","unsupported_country_region_territory"];
const causes=["deadline","aborted","fetch_binding","redirect","dns","tls","network","runtime_type","unknown"];
const http=n=>Number.isInteger(n)&&n>=100&&n<=599?n:null;
export function aiDiagnostic(status,body,stage="verify"){
 const b=body&&typeof body==="object"?body:{};
 let error=status===401?"unauthorized":status===404?"not_found":Object.hasOwn(keys,b.error)?b.error:status===429?"rate_limit":status>=500?"provider_unavailable":"invalid_response";
 return {error,label:keys[error],source:b.source==="openai"?"openai":status===null?"browser":"worker",stage:stages.includes(b.stage)?b.stage:stages.includes(stage)?stage:"verify",httpStatus:http(status),upstreamStatus:b.source==="openai"?http(b.upstreamStatus):null,providerCode:b.source==="openai"&&codes.includes(b.providerCode)?b.providerCode:null,cause:b.source==="worker"&&causes.includes(b.cause)?b.cause:null};
}
export function aiFailureLabel(code){return Object.hasOwn(keys,code)?keys[code]:code==="sign_in_required"?"aiSignIn":"aiResponseFailed"}
export function diagnosticText(d){if(!d)return "";return [C.model,d.source.toUpperCase(),d.stage,d.httpStatus?"HTTP "+d.httpStatus:null,d.upstreamStatus?"OpenAI HTTP "+d.upstreamStatus:null,d.providerCode||d.error,d.cause,"FE "+CORE.version,d.backend?"BE "+d.backend:null,d.workerVersion?"Worker "+d.workerVersion:null].filter(Boolean).join(" · ")}
// Retry only Cluster Note's explicitly unauthorized response; never retry upstream charges or quota failures.
export async function withAgentLogin({sub,loginCredential,recoverLogin,invalidateLogin,active,request}){
 let c=await loginCredential(sub);if(!active())return null;if(!c?.token)c=await recoverLogin(sub);if(!active())return null;if(!c?.token)return {status:401,body:{error:"unauthorized"}};
 let result=await request(c.token);if(!active())return null;
 if(result.status===401&&result.body?.error==="unauthorized"){invalidateLogin(c.token);c=await recoverLogin(sub);if(!active())return null;if(!c?.token)return result;result=await request(c.token);if(!active())return null;if(result.status===401&&result.body?.error==="unauthorized")invalidateLogin(c.token)}
 return result;
}
export function isVerifiedAiResponse(result,mode){return result?.status===200&&result.body?.ok===true&&result.body.model===C.model&&(mode==="model"?(result.body.mode===undefined||result.body.mode==="model"):result.body.mode==="response")}
