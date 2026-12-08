import {CORE} from "./linkcore.js?v=0117";
const C=CORE.agentAPI.permissionPolicy;
export const validScope=s=>typeof s==="string"&&(s==="root"||/^repo_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s));
const fail=code=>Object.assign(Error(code),{code});
export const emptyPolicy=()=>({enabled:false,rules:[]});
export const isInitialPolicy=policy=>policy.enabled===false&&policy.rules.length===0;
// Only the explicit confirmed reset bypasses retention of deny guards.
export function resetPolicy(confirmed){if(confirmed!==true)throw fail("confirmation_required");return emptyPolicy()}
export const permissionCode=r=>C.bits.map((b,i)=>r.mask&b?C.rights[i]:"-").join("")+"@"+r.path+"_"+r.mode;
// Lexical Windows path validation only; not a filesystem security boundary.
export function normalizePath(p){
 if(typeof p!=="string"||!p.length||p.length>C.maxPath)throw fail("invalid_path");
 if(p===C.allPath)return p;
 if(!/^[a-zA-Z]:\\/.test(p)||/[\x00-\x1f\x7f<>:"/|?*]/.test(p.slice(2)))throw fail("invalid_path");
 const parts=p.slice(3).replace(/\\+$/,"").split("\\");
 if(parts.length===1&&parts[0]==="")return p[0].toUpperCase()+":\\";
 if(parts.some(x=>!x||x==="."||x===".."||/[. ]$/.test(x)||/^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(x)||x.includes("~")))throw fail("invalid_path");
 return p[0].toUpperCase()+":\\"+parts.join("\\");
}
const key=p=>p.toLowerCase();
export const visibleRules=policy=>policy.rules.filter(r=>r.deleted!==true);
export const guardCount=policy=>policy.rules.length-visibleRules(policy).length;
export const ruleExpired=(r,now=Date.now())=>r.expiresAt!==null&&(!Number.isFinite(Date.parse(r.expiresAt))||Date.parse(r.expiresAt)<=now);
// Raw PowerShell cannot enforce individual filesystem rules. Only an active,
 // explicitly automatic, full-device grant with no narrower restrictions qualifies.
export function hasFullPowerShellGrant(policy,now=Date.now()){
 const full=r=>r?.enabled===true&&r.deleted!==true&&r.mask===C.maxMask&&r.mode==="auto"&&!ruleExpired(r,now);
 return policy?.enabled===true&&Array.isArray(policy.rules)&&policy.rules.some(r=>r.path===C.allPath&&full(r))&&policy.rules.every(full);
}
// Prepare the explicitly confirmed workspace shortcut without weakening narrower path guards.
export function prepareWorkspaceFullGrant(policy,now=Date.now()){
 if(!policy||typeof policy.enabled!=="boolean"||!Array.isArray(policy.rules))throw fail("invalid_policy");
 if(hasFullPowerShellGrant(policy,now))return null;
 const all=policy.rules.find(r=>r.path===C.allPath),other=policy.rules.filter(r=>r.path!==C.allPath);
 const candidate={path:C.allPath,mask:C.maxMask,mode:"auto",enabled:true,durationMinutes:all&&!all.deleted&&all.mask===C.maxMask&&all.mode==="auto"&&!ruleExpired(all,now)?all.durationMinutes:C.workspaceQuickGrantMinutes,expiresAt:null};
 if(!hasFullPowerShellGrant({enabled:true,rules:[candidate,...other]},now))throw fail("restricted_paths");
 const rules=all?policy.rules.map(r=>r===all?candidate:r):[...policy.rules,candidate];
 const next=validatePolicy({enabled:true,rules},policy,now);
 // An expired identical rule cannot be renewed by the normal save endpoint.
 if(!hasFullPowerShellGrant(next,now))throw fail("expired_grant");
 return next;
}
// A deleted rule retains only a non-granting path guard; never falls through to ALL.
const tombstone=path=>({path,mask:C.minMask,mode:C.defaultMode,enabled:false,durationMinutes:null,expiresAt:null,deleted:true});
export function upsertRule(policy,rule){const path=normalizePath(rule.path),i=policy.rules.findIndex(r=>key(r.path)===key(path));if(i>=0&&!policy.rules[i].deleted)throw fail("duplicate_path");const rules=policy.rules.slice();if(i>=0)rules[i]={...rule,path,deleted:false};else rules.push({...rule,path,deleted:false});return {...policy,rules}}
export function policyChangeKind(before,after){const old=new Map(before.rules.map(r=>[key(r.path),r]));const changes=new Set();for(const r of after.rules){const p=old.get(key(r.path));if(r.deleted===true&&p?.deleted!==true)changes.add("delete");else if(r.deleted!==true&&(!p||p.deleted===true))changes.add("add");else if(r.deleted!==true&&p.enabled!==r.enabled)changes.add(r.enabled?"resume":"pause");else if(r.deleted!==true&&(p.mask!==r.mask||p.mode!==r.mode||p.durationMinutes!==r.durationMinutes))changes.add("edit")}return changes.size===1&&before.enabled===after.enabled?[...changes][0]:"save"}
export function validatePolicy(input,previous=emptyPolicy(),now=Date.now()){
 if(!input||typeof input.enabled!=="boolean"||!Array.isArray(input.rules)||input.rules.length>C.maxRules+C.maxGuards)throw fail("invalid_policy");
 const prior=new Map(previous.rules.map(r=>[key(r.path),r])),seen=new Set(),rules=[];
 for(const r of input.rules){
  if(!r||r.deleted!==undefined&&typeof r.deleted!=="boolean"||typeof r.enabled!=="boolean"||!Number.isInteger(r.mask)||r.mask<C.minMask||r.mask>C.maxMask||!C.modes.includes(r.mode)||!(r.durationMinutes===null||Number.isSafeInteger(r.durationMinutes)&&r.durationMinutes>=CORE.agentAPI.minGrantMinutes&&r.durationMinutes<=CORE.agentAPI.maxGrantMinutes))throw fail("invalid_rule");
  const path=normalizePath(r.path),k=key(path);if(seen.has(k))throw fail("duplicate_path");seen.add(k);
  const old=prior.get(k);if(r.deleted===true){rules.push(tombstone(path));continue}
  const same=old&&old.deleted!==true&&old.mask===r.mask&&old.mode===r.mode&&old.durationMinutes===r.durationMinutes;
  rules.push({path,mask:r.mask,mode:r.mode,enabled:r.enabled,durationMinutes:r.durationMinutes,expiresAt:r.durationMinutes===null?null:same?old.expiresAt:new Date(now+r.durationMinutes*60000).toISOString()});
 }
 // Revocation tombstones prevent unintended fallback to broader rules.
 for(const old of previous.rules)if(!seen.has(key(old.path)))rules.push(tombstone(old.path));
 const result={enabled:input.enabled,rules};if(visibleRules(result).length>C.maxRules)throw fail("rule_limit");if(guardCount(result)>C.maxGuards)throw fail("guard_limit");
 return result;
}
export function previewPermission(policy,requests,now=Date.now()){
 if(!Array.isArray(requests)||!requests.length||requests.length>C.maxRules)throw fail("invalid_requests");
 const decisions=requests.map(r=>{
  const path=normalizePath(r?.path);if(path===C.allPath||!Number.isInteger(r.mask)||r.mask<=C.minMask||r.mask>C.maxMask)throw fail("invalid_request");
  const k=key(path);let rule=null,length=-1;for(const candidate of policy.rules){const c=key(candidate.path),all=candidate.path===C.allPath,n=all?0:c.length;if(n>length&&(all||k===c||k.startsWith(c+(candidate.path.endsWith("\\")?"":"\\")))){rule=candidate;length=n}}
  const reason=!policy.enabled?"policy_paused":!rule?"no_rule":rule.deleted===true?"rule_deleted":!rule.enabled?"rule_paused":ruleExpired(rule,now)?"rule_expired":(rule.mask&r.mask)!==r.mask?"insufficient_permission":null;
  return {path,decision:reason?"deny":rule.mode,reason,rule:rule?.path??null};
 });
 return {decision:decisions.some(x=>x.decision==="deny")?"deny":decisions.some(x=>x.decision==="allow")?"allow":"auto",decisions,executionReady:false,lexicalOnly:true};
}
export const permissionMcpTools=Object.freeze([
 {name:"permission_status",description:"Read policy draft status; no execution authority.",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:"permission_preview",description:"Preview lexical RWXD decisions; never grants execution.",inputSchema:{type:"object",properties:{requests:{type:"array",minItems:1,maxItems:C.maxRules,items:{type:"object",properties:{path:{type:"string"},mask:{type:"integer",minimum:C.minMask+1,maximum:C.maxMask}},required:["path","mask"],additionalProperties:false}}},required:["requests"],additionalProperties:false},annotations:{readOnlyHint:true}}
]);
