import {randomUUID} from "node:crypto";
import {CORE} from "../linkcore.js";
const C=CORE.agentAPI;
export function createPathApprovalQueue({now=Date.now,record=()=>{},limit=C.maxActiveGrants,ttl=C.approvalSeconds*1000}={}){
 const pending=new Map();
 const emit=(event,entry,ok)=>{try{record({event:"path_approval_"+event,trace:entry.trace,requestId:entry.id,operation:entry.operation,ok,durationMs:Math.max(0,now()-entry.createdAt)})}catch{}};
 function settle(id,decision,reason){const e=pending.get(id);if(!e)return false;pending.delete(id);clearTimeout(e.timer);const ok=decision===true&&now()<e.expiresAt;emit(ok?"approved":reason,e,ok);e.resolve(ok);return true}
 function request({trace,operation,path,mask,summary}){
 if(pending.size>=limit)return Promise.resolve(false);
 return new Promise(resolve=>{const id=randomUUID(),createdAt=now(),e={id,trace,operation,path,mask,summary,createdAt,expiresAt:createdAt+ttl,resolve};e.timer=setTimeout(()=>settle(id,false,"expired"),ttl);pending.set(id,e);emit("requested",e,true)});
 }
 function list(){for(const [id,e] of pending)if(now()>=e.expiresAt)settle(id,false,"expired");return [...pending.values()].map(({id,trace,operation,path,mask,summary,createdAt,expiresAt})=>({id,trace,operation,path,mask,summary,createdAt,expiresAt}))}
 function decide(id,approved){if(typeof approved!=="boolean"||!pending.has(id))return false;return settle(id,approved,"denied")}
 function cancelAll(){for(const id of pending.keys())settle(id,false,"cancelled")}
 return {request,list,decide,cancelAll};
}
