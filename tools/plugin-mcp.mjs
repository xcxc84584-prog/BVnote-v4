import {CORE} from "../linkcore.js";
import {REPOSITORY_AGENT,REMOTE_AGENT} from "../remote-agent-protocol.js";
import {readFile,stat,writeFile} from "node:fs/promises";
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
 if(!names.includes(name))throw new Error("Tool not authorized or not deployed: "+name+"; available: "+names.join(", "));
 const args=JSON.parse(raw);if(flags.length){if(flags.length!==2||!flags[1])throw Error("invalid_flags");if(flags[0]==="--input"&&name==="repo_upload"){if((await stat(flags[1])).size>REPOSITORY_AGENT.fileBytes)throw Error("repo_upload_too_large");args.content=(await readFile(flags[1])).toString("base64")}else if(flags[0]!=="--output"||name!=="repo_read_attachment")throw Error("invalid_flags")}
 const response=await rpc("tools/call",{name,arguments:args});if(flags[0]==="--output"){const data=response.result?.structuredContent?.value;if(typeof data?.contentBase64!=="string")throw Error("invalid_response");await writeFile(flags[1],Buffer.from(data.contentBase64,"base64"),{flag:"wx"});console.log(JSON.stringify({ok:true,bytes:Buffer.from(data.contentBase64,"base64").length,next:data.next}));}else console.log(JSON.stringify(response,null,2));
}
}catch(e){console.error(e.message);process.exitCode=1}}
