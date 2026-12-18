import {uuid,plain,size} from "./contract.js";
const active=new Set(["queued","running","stopping"]);
// Only immutable finished Pro audit rows; do not replicate unrelated Basic audit history.
export function validProAudit(row){
 const p=row?.psRecord,t=Date.parse(row?.createdAt);
 return plain(row)&&uuid(row.id)&&typeof row.agentName==="string"&&row.agentName.length<=160&&Number.isFinite(t)&&plain(p)&&p.id===row.id&&p.type==="powershell"&&p.storageLocation==="Pro Cloud Storage"&&typeof p.state==="string"&&!active.has(p.state)&&Number.isFinite(p.ended)&&Array.isArray(p.streams)&&(p.executionLocation===null||typeof p.executionLocation==="string"&&p.executionLocation.length<=255)&&size(row)<=64*1024;
}
