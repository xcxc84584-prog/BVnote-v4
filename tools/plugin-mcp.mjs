import {CORE} from "../linkcore.js";
import {REPOSITORY_AGENT,REMOTE_AGENT,TRANSFER_PROFILE} from "../remote-agent-protocol.js";
import {createHash} from "node:crypto";
import {benchmark,byteLength,transferMetrics} from "../cli/mcp-performance.mjs";
import {downloadFile,uploadChunk,sourceFingerprint} from "../cli/file-transfer.mjs";
import {open,readFile,stat,writeFile} from "node:fs/promises";
const P=CORE.agentAPI.pluginMCP;
const [name="status",raw="{}",...flags]=process.argv.slice(2);
const token=process.env.CLUSTER_AGENT_TOKEN;
if(!token){console.error("Set CLUSTER_AGENT_TOKEN to an authorized plugin grant");process.exitCode=1}else{
try{
const url=new URL(process.env.CLUSTER_MCP_URL||P.url);
if(url.protocol!=="https:"||url.hostname==="example.workers.dev")throw new Error("Configure a real HTTPS MCP URL first");
let id=0;
async function rpc(method,params={},metrics=null){
 const started=performance.now(),body=JSON.stringify({jsonrpc:"2.0",id:++id,method,params});
 const r=await fetch(url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json, text/event-stream"},body,signal:AbortSignal.timeout(Math.max(P.timeoutMs,REMOTE_AGENT.taskTimeoutMs+CORE.agentAPI.localPS.timeoutMs))});
 const raw=await r.text(),b=JSON.parse(raw);if(metrics)Object.assign(metrics,{durationMs:performance.now()-started,requestBytes:byteLength(body),responseBytes:byteLength(raw),serverTiming:r.headers.get("Server-Timing")});if(!r.ok||b.error||b.result?.isError)throw new Error(JSON.stringify(b));return b;
}
if(name==="tools/list")console.log(JSON.stringify(await rpc("tools/list"),null,2));
else{
 const args=JSON.parse(raw);
 const call=async(tool,data,metrics)=>{const r=await rpc("tools/call",{name:tool,arguments:data},metrics);const v=r.result?.structuredContent;if(!v||v.ok===false)throw Error(JSON.stringify(v));return v.value??v};
 // Direct calls are authorized and validated by the server; avoid a redundant catalog RTT.
 if(name==="benchmark"){const report=await benchmark(args,call);console.log(JSON.stringify(report,null,2));if(report.failed)process.exitCode=1}
 else
 if(name==="repo_send"||name==="repo_resume"){
  const {file,session,mime="application/octet-stream",...scope}=args;
  const h=await open(file,"r");let sid=session;
  try{const st=await h.stat(),fingerprint=sourceFingerprint(st),hash=createHash("sha256");for await(const b of h.createReadStream({autoClose:false,start:0}))hash.update(b);if(sourceFingerprint(await h.stat())!==fingerprint)throw Error("file_changed");const sha256=hash.digest("hex");let v=session?await call("repo_upload_status",{...scope,session}):await call("repo_upload_start",{...scope,name:file.split(/[\\/]/).pop(),mime,total:st.size,sha256});sid=v.session??session;if(v.total!==st.size)throw Error("size_mismatch");if(v.sha256&&v.sha256!==sha256)throw Error("checksum_mismatch");if(!Number.isSafeInteger(v.nextOffset)||v.nextOffset<0||v.nextOffset>st.size)throw Error("invalid_offset");console.error("Session: "+sid);
  const transferStart=performance.now(),initialOffset=v.nextOffset;
  let recoveries=0;
  while(v.nextOffset<st.size){
   if(sourceFingerprint(await h.stat())!==fingerprint)throw Error("file_changed");
   const offset=v.nextOffset,chunkBytes=v.chunkBytes??REPOSITORY_AGENT.fileBytes;
   if(!Number.isSafeInteger(chunkBytes)||chunkBytes<1||chunkBytes>REPOSITORY_AGENT.fileBytes)throw Error("invalid_chunk");
   const b=Buffer.alloc(Math.min(chunkBytes,st.size-offset));let pos=0;while(pos<b.length){const {bytesRead}=await h.read(b,pos,b.length-pos,offset+pos);if(!bytesRead)throw Error("file_changed");pos+=bytesRead}
   if(sourceFingerprint(await h.stat())!==fingerprint)throw Error("file_changed");
   const result=await uploadChunk({call,scope,session:sid,offset,bytes:b,total:st.size,sha256});v=result.value;recoveries+=Number(result.recovered);
   console.error(v.nextOffset+"/"+st.size);
  }
  if(sourceFingerprint(await h.stat())!==fingerprint)throw Error("file_changed");
  const result=await call("repo_upload_finish",{...scope,session:sid});console.error(JSON.stringify({event:"cli_upload",recoveries,...transferMetrics(st.size-initialOffset,performance.now()-transferStart)}));console.log(JSON.stringify(result,null,2));
  }catch(e){if(sid)console.error("Resume session: "+sid);throw e}finally{await h.close()}
 }else if(name==="repo_download"||name==="fs_download"){
  const {file,parallel=TRANSFER_PROFILE.parallel,...scope}=args;
  const tool=name==="repo_download"?"repo_read_attachment":"fs_read";
  const device=await call("remote_status",{deviceId:scope.deviceId});
  const profile=device.transferProfile===TRANSFER_PROFILE.revision?TRANSFER_PROFILE:TRANSFER_PROFILE.legacy;
  const length=name==="repo_download"?profile.repoBytes:profile.fsBytes;
  const read=(offset,length)=>call(tool,{...scope,offset,length,...(tool==="fs_read"?{encoding:"base64"}:{})});
  const result=await downloadFile({file,parallel,length,read,maxBytes:CORE.agentAPI.allowallMaxBytes});
  console.log(JSON.stringify({ok:true,...result}));
 }else{
 if(flags.length){if(flags.length!==2||!flags[1])throw Error("invalid_flags");if(flags[0]==="--input"&&name==="repo_upload"){if((await stat(flags[1])).size>REPOSITORY_AGENT.fileBytes)throw Error("repo_upload_too_large");args.content=(await readFile(flags[1])).toString("base64")}else if(flags[0]!=="--output"||name!=="repo_read_attachment")throw Error("invalid_flags")}
 const response=await rpc("tools/call",{name,arguments:args});if(flags[0]==="--output"){const data=response.result?.structuredContent?.value;if(typeof data?.contentBase64!=="string")throw Error("invalid_response");await writeFile(flags[1],Buffer.from(data.contentBase64,"base64"),{flag:"wx"});console.log(JSON.stringify({ok:true,bytes:Buffer.from(data.contentBase64,"base64").length,next:data.next}));}else console.log(JSON.stringify(response,null,2));
}}
}catch(e){console.error(e.message);process.exitCode=1}}
