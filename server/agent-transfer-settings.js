import {CORE} from "../linkcore.js";
const A=CORE.agentAPI,C=A.transferSettings;
const failure=(code,status=400)=>Object.assign(Error(code),{status});
export function readTransferSettings(row={}){
 const throughputMiB=Number(row?.transfer_throughput_mib??C.defaultThroughputMiB),limitMiB=Number(row?.transfer_limit_mib??C.defaultLimitMiB),revision=Number(row?.transfer_revision??0);
 if(!Number.isSafeInteger(throughputMiB)||throughputMiB<C.minThroughputMiB||throughputMiB>C.maxThroughputMiB||!C.limitsMiB.includes(limitMiB)||!Number.isSafeInteger(revision)||revision<0)throw failure("invalid_transfer_settings",503);
 return {throughputMiB,limitMiB,revision};
}
export const effectiveTransferLimit=(settings,claim)=>Math.min(settings.limitMiB*C.bytesPerMiB,claim.allowall===true?A.allowallMaxBytes:A.transferMaxBytes);
export async function paceCloudTransfer(sql,owner,bytes,{sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 if(!Number.isSafeInteger(bytes)||bytes<0)throw failure("invalid_transfer_size");
 if(!bytes)return;
 // Reserve a bounded account-level time slot atomically across Worker instances.
 const [row]=await sql`UPDATE cn_users SET transfer_cloud_next_at=GREATEST(transfer_cloud_next_at,clock_timestamp())+(${bytes}::double precision/(transfer_throughput_mib::double precision*${C.bytesPerMiB}))*interval '1 second' WHERE id=${owner} AND transfer_cloud_next_at<=clock_timestamp()+${C.cloudQueueMs}::double precision*interval '1 millisecond' RETURNING ceil(extract(epoch FROM (transfer_cloud_next_at-clock_timestamp()))*1000)::integer AS wait_ms`;
 if(!row)throw failure("transfer_busy",429);
 const wait=Number(row.wait_ms);
 if(!Number.isFinite(wait))throw failure("transfer_budget_unavailable",503);
 if(wait>C.minPaceWaitMs)await sleep(wait);
}
export async function transferSettingsControl(req,sql,claims){
 const trace=crypto.randomUUID(),start=Date.now();let status=500,action="invalid";
 const reply=(v,s=200)=>{status=s;return Response.json({ok:s<400,trace,...v},{status:s,headers:{"Cache-Control":"no-store"}})};
 try{
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
 if(!claims?.sub)return reply({error:"unauthorized"},401);
 const r=req.body?.getReader();if(!r)return reply({error:"invalid_request"},400);
 let text="",bytes=0;const decoder=new TextDecoder();try{for(;;){const {done,value}=await r.read();if(done)break;bytes+=value.byteLength;if(bytes>CORE.agentAPI.localPS.maxBodyBytes){await r.cancel();return reply({error:"too_large"},413)}text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}finally{r.releaseLock()}
 let b;try{b=JSON.parse(text)}catch{return reply({error:"invalid_json"},400)}
 if(!b||typeof b!=="object"||Array.isArray(b))return reply({error:"invalid_request"},400);
 action=b.action;
 let rows;
 if(action==="status"&&Object.keys(b).length===1)rows=await sql`SELECT transfer_throughput_mib,transfer_limit_mib,transfer_revision FROM cn_users WHERE id=${claims.sub}`;
 else if(action==="configure"&&Object.keys(b).length===2){
 if(Object.hasOwn(b,"throughputMiB")&&Number.isSafeInteger(b.throughputMiB)&&b.throughputMiB>=C.minThroughputMiB&&b.throughputMiB<=C.maxThroughputMiB)rows=await sql`UPDATE cn_users SET transfer_throughput_mib=${b.throughputMiB},transfer_revision=transfer_revision+1 WHERE id=${claims.sub} RETURNING transfer_throughput_mib,transfer_limit_mib,transfer_revision`;
 else if(Object.hasOwn(b,"limitMiB")&&C.limitsMiB.includes(b.limitMiB))rows=await sql`UPDATE cn_users SET transfer_limit_mib=${b.limitMiB},transfer_revision=transfer_revision+1 WHERE id=${claims.sub} RETURNING transfer_throughput_mib,transfer_limit_mib,transfer_revision`;
 else return reply({error:"invalid_arguments"},400);
 }else return reply({error:"invalid_arguments"},400);
 if(!rows.length)return reply({error:"unauthorized"},401);
 return reply(readTransferSettings(rows[0]));
 }catch(e){return reply({error:e.status?e.message:"transfer_settings_unavailable"},e.status||503)}
 finally{const durationMs=Date.now()-start;console.info("transfer_settings_http",{trace,action,status,ok:status<400,durationMs});try{await sql`INSERT INTO cn_logs(owner,id,ts,kind,event,status,duration_ms,ok) SELECT id,${trace}::uuid,clock_timestamp(),${status<400?"http":"error"},${"transfer_settings_"+(["status","configure"].includes(action)?action:"invalid")+":"+trace},${status},${durationMs},${status<400} FROM cn_users WHERE id=${claims?.sub??""}`}catch{}}
}
