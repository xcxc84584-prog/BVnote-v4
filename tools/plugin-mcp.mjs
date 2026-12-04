import {CORE} from "../linkcore.js";
const P=CORE.agentAPI.pluginMCP;
const [name="status",raw="{}"]=process.argv.slice(2);
const token=process.env.CLUSTER_AGENT_TOKEN;
if(!token||!P.operations.includes(name)){console.error("Set CLUSTER_AGENT_TOKEN to an authorized storage grant; commands: "+P.operations.join(", "));process.exitCode=1}else{
try{
const url=new URL(process.env.CLUSTER_MCP_URL||P.url);
if(url.protocol!=="https:"||url.hostname==="example.workers.dev")throw new Error("Configure a real HTTPS MCP URL first");
const r=await fetch(url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:JSON.parse(raw)}}),signal:AbortSignal.timeout(P.timeoutMs)});
const b=await r.json();if(!r.ok||b.error||b.result?.isError)process.exitCode=1;console.log(JSON.stringify(b,null,2));
}catch(e){console.error(e.message);process.exitCode=1}}
