import {TRANSFER_PROFILE as P} from "../remote-agent-protocol.js";
// Read-only benchmark: no file modifications, no model calls, no hidden retries.
export const benchmarkConfig=Object.freeze({maxCount:P.benchmarkCount,maxParallel:P.parallel,defaultCount:5,defaultParallel:1,readTools:Object.freeze(["status","remote_status","workspace_roots","fs_list","fs_stat","fs_read","repo_context","repo_list","repo_entries","repo_read","repo_read_attachment","metadata","download_chunk"])});
export const byteLength=value=>Buffer.byteLength(value,"utf8");
export function transferMetrics(bytes,durationMs){return {bytes,durationMs:Math.round(durationMs),KiBps:durationMs>0?Math.round(bytes/1024*1000/durationMs*100)/100:null}}
function payload(v){if(typeof v?.contentBase64==="string")return Buffer.from(v.contentBase64,"base64").length;if(typeof v?.content==="string")return v.encoding==="base64"?Buffer.from(v.content,"base64").length:byteLength(v.content);if(typeof v?.text==="string")return byteLength(v.text);return 0}
export async function benchmark({tool,args={},count=benchmarkConfig.defaultCount,parallel=benchmarkConfig.defaultParallel},call){
 const C=benchmarkConfig;if(!C.readTools.includes(tool)||!args||typeof args!=="object"||Array.isArray(args)||!Number.isSafeInteger(count)||count<1||count>C.maxCount||!Number.isSafeInteger(parallel)||parallel<1||parallel>C.maxParallel||parallel>count)throw Error("invalid_benchmark");
 let cursor=0;const samples=new Array(count),started=performance.now();
 await Promise.all(Array.from({length:parallel},async()=>{while(cursor<count){const i=cursor++,begin=performance.now(),metrics={};try{const v=await call(tool,args,metrics);samples[i]={ok:true,...metrics,durationMs:Math.round(performance.now()-begin),payloadBytes:payload(v)}}catch{samples[i]={ok:false,...metrics,durationMs:Math.round(performance.now()-begin),payloadBytes:0}}}}));
 const wallMs=performance.now()-started,success=samples.filter(x=>x.ok),times=success.map(x=>x.durationMs).sort((a,b)=>a-b),percentile=p=>times.length?times[Math.max(0,Math.ceil(times.length*p)-1)]:null;
 const sum=key=>samples.reduce((n,s)=>n+(s[key]||0),0),bytes=sum("payloadBytes");
 return {tool,count,parallel,passed:success.length,failed:count-success.length,wallMs:Math.round(wallMs),requestsPerSecond:Math.round(success.length*100000/wallMs)/100,p50Ms:percentile(.5),p95Ms:percentile(.95),payload:transferMetrics(bytes,wallMs),requestBytes:sum("requestBytes"),responseBytes:sum("responseBytes"),samples};
}
