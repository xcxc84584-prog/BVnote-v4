import {CORE} from "../linkcore.js";
import {normalizePath,previewPermission} from "../agent-permission-policy.js";
import {createPathApprovalQueue} from "./path-approval.mjs";
const A=CORE.agentAPI,C=A.permissionPolicy;
const fail=code=>Object.assign(Error(code),{code});
export function createPathControl({owner,scope,now=Date.now,record=()=>{}}){
 if(!owner||!scope)throw fail("invalid_context");
 let revision=-1,policy={enabled:false,rules:[]},lease=0,signature="";
 const approvals=createPathApprovalQueue({now,record});
 const leaseMs=C.timeoutMs;
 function loadPolicy(){return now()<lease?structuredClone(policy):{enabled:false,rules:[]}}
 function sync(b){
 if(b.owner!==owner||b.scope!==scope||!Number.isSafeInteger(b.revision)||b.revision<revision||typeof b.policy?.enabled!=="boolean"||!Array.isArray(b.policy.rules)||b.policy.rules.length>C.maxRules+C.maxGuards)throw fail("invalid_policy");
 const seen=new Set();
 for(const r of b.policy.rules){const p=normalizePath(r.path),k=p.toLowerCase();if(p!==r.path||seen.has(k)||!Number.isInteger(r.mask)||r.mask<C.minMask||r.mask>C.maxMask||!C.modes.includes(r.mode)||typeof r.enabled!=="boolean"||r.deleted!==undefined&&typeof r.deleted!=="boolean"||!(r.expiresAt===null||typeof r.expiresAt==="string"&&Number.isFinite(Date.parse(r.expiresAt))))throw fail("invalid_policy");seen.add(k)}
 const next=JSON.stringify(b.policy);if(b.revision===revision&&next!==signature)throw fail("revision_conflict");
 if(b.revision!==revision||next!==signature)approvals.cancelAll();
 revision=b.revision;signature=next;policy=structuredClone(b.policy);lease=now()+leaseMs;
 return {revision,expiresAt:lease};
 }
 function disconnect(){lease=0;approvals.cancelAll()}
 async function approve(r){if(previewPermission(loadPolicy(),[{path:r.path,mask:r.mask}]).decision!=="allow")return false;return approvals.request(r)}
 function list(){if(now()>=lease)disconnect();return approvals.list()}
 function decide(id,allow){if(now()>=lease){disconnect();return false}const r=approvals.list().find(x=>x.id===id);if(!r)return false;if(previewPermission(loadPolicy(),[{path:r.path,mask:r.mask}]).decision!=="allow")return approvals.decide(id,false);return approvals.decide(id,allow)}
 return {sync,disconnect,loadPolicy,approve,list,decide};
}
