import {CORE} from "../linkcore.js";
import {readTransferSettings} from "./agent-transfer-settings.js";
import {emptyPolicy,validScope,validatePolicy,previewPermission,visibleRules,guardCount,policyChangeKind,resetPolicy} from "../agent-permission-policy.js";
const C=CORE.agentAPI.permissionPolicy;
export async function permissionControl(req,sql,claims){
 const trace=crypto.randomUUID(),start=Date.now();let action="invalid",scope=null,status=500,bytesIn=0,bytesOut=0;
 const reply=(v,s=200)=>{status=s;const raw=JSON.stringify({...v,trace});bytesOut=new TextEncoder().encode(raw).length;return new Response(raw,{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}})};
 try{
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
 if(Number(req.headers.get("Content-Length"))>C.maxBodyBytes)return reply({error:"too_large"},413);
 const reader=req.body?.getReader(),chunks=[];if(!reader)return reply({error:"invalid_request"},400);
 try{while(true){const {done,value}=await reader.read();if(done)break;bytesIn+=value.byteLength;if(bytesIn>C.maxBodyBytes){await reader.cancel();return reply({error:"too_large"},413)}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(bytesIn);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.byteLength}
 let b;try{b=JSON.parse(new TextDecoder().decode(bytes))}catch{return reply({error:"invalid_json"},400)}
 if(!b||!C.actions.includes(b.action)||!validScope(b.scope))return reply({error:"invalid_request"},400);
 scope=b.scope;action=b.action;
 if(action==="audit"){const rows=await sql`SELECT ts,event,status,ok,duration_ms FROM cn_logs WHERE owner=${claims.sub} AND left(event,length(${"permission_saved:"+scope+":"}))=${"permission_saved:"+scope+":"} ORDER BY ts DESC LIMIT ${C.auditLimit}`;return reply({rows})}
 // The permission service must remain usable during a staggered transfer-schema rollout.
 let row,transferSettings,transferSettingsUnavailable=false;
 if(action==="list"){
  try{[row]=await sql`SELECT p.revision,p.policy,u.transfer_throughput_mib,u.transfer_limit_mib,u.transfer_revision FROM cn_users u LEFT JOIN cn_agent_permission_policies p ON p.owner=u.id AND p.scope=${scope} WHERE u.id=${claims.sub}`;transferSettings=readTransferSettings(row)}
  catch(e){if(e?.code!=="42703")throw e;[row]=await sql`SELECT revision,policy FROM cn_agent_permission_policies WHERE owner=${claims.sub} AND scope=${scope}`;transferSettingsUnavailable=true;console.warn("transfer_settings_schema_pending",{trace})}
 }else [row]=await sql`SELECT revision,policy FROM cn_agent_permission_policies WHERE owner=${claims.sub} AND scope=${scope}`;
 const revision=Number(row?.revision??0),policy=row?.policy??emptyPolicy();
 if(action==="status")return reply({revision,enabled:policy.enabled,ruleCount:visibleRules(policy).length,guardCount:guardCount(policy),executionReady:false,devicePaired:false});
 if(action==="list")return reply({revision,policy,executionReady:false,...(transferSettingsUnavailable?{transferSettingsUnavailable:true}:{transferSettings})});
 if(action==="preview")return reply(previewPermission(policy,b.requests));
 if(!Number.isSafeInteger(b.revision)||b.revision!==revision)return reply({error:"revision_conflict"},409);
 const updated=action==="reset"?resetPolicy(b.confirm):validatePolicy(b.policy,policy),next=revision+1,event="permission_saved:"+scope+":"+trace+":"+(action==="reset"?"reset":policyChangeKind(policy,updated));
 const rows=await sql`WITH changed AS (
 INSERT INTO cn_agent_permission_policies(owner,scope,revision,policy) VALUES(${claims.sub},${scope},${next},${JSON.stringify(updated)}::jsonb)
 ON CONFLICT(owner,scope) DO UPDATE SET revision=excluded.revision,policy=excluded.policy,updated_at=clock_timestamp()
 WHERE cn_agent_permission_policies.revision=${revision}
 RETURNING owner,revision,policy
 ), audit AS (INSERT INTO cn_logs(owner,id,ts,kind,event,status,duration_ms,ok)
 SELECT owner,${trace}::uuid,clock_timestamp(),'ui',${event},200,${Date.now()-start},true FROM changed)
 SELECT revision,policy FROM changed`;
 if(!rows.length)return reply({error:"revision_conflict"},409);
 return reply({revision:Number(rows[0].revision),policy:rows[0].policy,executionReady:false});
 }catch(e){if(["invalid_policy","invalid_rule","invalid_path","duplicate_path","rule_limit","guard_limit","confirmation_required","invalid_requests","invalid_request"].includes(e?.code))return reply({error:e.code},400);return reply({error:"permission_service_unavailable"},503)}
 finally{
 const durationMs=Date.now()-start,ok=status<400;
 console.info("permission_http",{trace,action,status,ok,durationMs,bytesIn,bytesOut,KBps:durationMs>0?Math.round((bytesIn+bytesOut)/1024*1000/durationMs):null});
 if(!ok)console.warn("permission_error",{trace,action,status});
 if(scope)try{await sql`INSERT INTO cn_logs(owner,id,ts,kind,event,status,duration_ms,ok) SELECT id,${crypto.randomUUID()}::uuid,clock_timestamp(),${ok?"http":"error"},${"permission_"+action+":"+trace},${status},${durationMs},${ok} FROM cn_users WHERE id=${claims.sub}`}catch{console.warn("permission_log_unavailable",{trace})}
 }
}
