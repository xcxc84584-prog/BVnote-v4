import {CORE} from "../linkcore.js";
import {REPOSITORY_AGENT,REMOTE_AGENT} from "../remote-agent-protocol.js";
import {createHash} from "node:crypto";
import {createReadStream} from "node:fs";
import {open,readFile,stat,writeFile} from "node:fs/promises";
const P=CORE.agentAPI.pluginMCP;
const [name="status",raw="{}",...flags]=process.argv.slice(2);
const token=process.env.CLUSTER_AGENT_TOKEN;
if(!token){console.error("Set CLUSTER_AGENT_TOKEN to an authorized plugin grant");process.exitCode=1}else{
try{
const url=new URL(process.env.CLUSTER_MCP_URL||P.url);
if(url.protocol!=="https:"||url.hostname==="example.workers.dev")throw new Error("Configure a real HTTPS MCP URL first");
let id=0;
async function rpc(method,params={}){
 const r=await fetch(url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:++id,method,params}),signal:AbortSignal.timeout(Math.max(P.timeoutMs,REMOTE_AGENT.taskTimeoutMs+CORE.agentAPI.localPS.timeoutMs))});
 const b=await r.json();if(!r.ok||b.error||b.result?.isError)throw new Error(JSON.stringify(b));return b;
}
const listing=await rpc("tools/list");
if(name==="tools/list")console.log(JSON.stringify(listing,null,2));
else{
 const names=listing.result?.tools?.map(t=>t.name)||[];
 if(!["repo_send","repo_resume","repo_download"].includes(name)&&!names.includes(name))throw new Error("Tool not authorized or not deployed: "+name+"; available: "+names.join(", "));
 const args=JSON.parse(raw);
 const call=async(tool,data)=>{if(!names.includes(tool))throw Error("Tool unavailable: "+tool);const r=await rpc("tools/call",{name:tool,arguments:data});const v=r.result?.structuredContent;if(!v||v.ok===false)throw Error(JSON.stringify(v));return v.value??v};
 if(name==="repo_send"||name==="repo_resume"){
  const {file,session,mime="application/octet-stream",...scope}=args;
  const h=await open(file,"r");let sid=session;
  try{const st=await h.stat(),hash=createHash("sha256");for await(const b of createReadStream(file))hash.update(b);const sha256=hash.digest("hex");let v=session?await call("repo_upload_status",{...scope,session}):await call("repo_upload_start",{...scope,name:file.split(/[\\/]/).pop(),mime,total:st.size,sha256});sid=v.session??session;if(v.total!==st.size)throw Error("size_mismatch");if(v.sha256&&v.sha256!==sha256)throw Error("checksum_mismatch");console.error("Session: "+sid);
  while(v.nextOffset<st.size){const offset=v.nextOffset,b=Buffer.alloc(Math.min(v.chunkBytes??REPOSITORY_AGENT.fileBytes,st.size-offset));const {bytesRead}=await h.read(b,0,b.length,offset);if(bytesRead!==b.length)throw Error("file_changed");v=await call("repo_upload_chunk",{...scope,session:sid,offset,content:b.toString("base64"),sha256:createHash("sha256").update(b).digest("hex")});if(v.nextOffset!==offset+b.length)throw Error("invalid_offset");console.error(v.nextOffset+"/"+st.size)}
  console.log(JSON.stringify(await call("repo_upload_finish",{...scope,session:sid}),null,2));
  }catch(e){if(sid)console.error("Resume session: "+sid);throw e}finally{await h.close()}
 }else if(name==="repo_download"){
  const {file,...scope}=args;const h=await open(file,"wx");try{let offset=0;for(;;){const v=await call("repo_read_attachment",{...scope,offset,length:REPOSITORY_AGENT.fileBytes});const b=Buffer.from(v.contentBase64,"base64");if(v.offset!==offset||v.next!==null&&v.next!==offset+b.length)throw Error("invalid_offset");await h.writeFile(b);offset+=b.length;if(v.next===null){if(offset!==v.size)throw Error("size_mismatch");break}}console.log(JSON.stringify({ok:true,bytes:offset}))}finally{await h.close()}
 }else{
 if(flags.length){if(flags.length!==2||!flags[1])throw Error("invalid_flags");if(flags[0]==="--input"&&name==="repo_upload"){if((await stat(flags[1])).size>REPOSITORY_AGENT.fileBytes)throw Error("repo_upload_too_large");args.content=(await readFile(flags[1])).toString("base64")}else if(flags[0]!=="--output"||name!=="repo_read_attachment")throw Error("invalid_flags")}
 const response=await rpc("tools/call",{name,arguments:args});if(flags[0]==="--output"){const data=response.result?.structuredContent?.value;if(typeof data?.contentBase64!=="string")throw Error("invalid_response");await writeFile(flags[1],Buffer.from(data.contentBase64,"base64"),{flag:"wx"});console.log(JSON.stringify({ok:true,bytes:Buffer.from(data.contentBase64,"base64").length,next:data.next}));}else console.log(JSON.stringify(response,null,2));
}}
}catch(e){console.error(e.message);process.exitCode=1}}
