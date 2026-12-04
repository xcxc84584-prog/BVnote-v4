import {CORE} from "../linkcore.js";
const P=CORE.agentAPI.pluginMCP;
const [name="status",raw="{}"]=process.argv.slice(2);
const token=process.env.CLUSTER_AGENT_TOKEN;
if(!token){console.error("Set CLUSTER_AGENT_TOKEN to an authorized plugin grant");process.exitCode=1}else{
try{
const url=new URL(process.env.CLUSTER_MCP_URL||P.url);
if(url.protocol!=="https:"||url.hostname==="example.workers.dev")throw new Error("Configure a real HTTPS MCP URL first");
let id=0;
async function rpc(method,params={}){
 const r=await fetch(url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:++id,method,params}),signal:AbortSignal.timeout(P.timeoutMs)});
 const b=await r.json();if(!r.ok||b.error||b.result?.isError)throw new Error(JSON.stringify(b));return b;
}
const listing=await rpc("tools/list");
if(name==="tools/list")console.log(JSON.stringify(listing,null,2));
else{
 const names=listing.result?.tools?.map(t=>t.name)||[];
 if(!names.includes(name))throw new Error("Tool not authorized or not deployed: "+name+"; available: "+names.join(", "));
 console.log(JSON.stringify(await rpc("tools/call",{name,arguments:JSON.parse(raw)}),null,2));
}
}catch(e){console.error(e.message);process.exitCode=1}}
