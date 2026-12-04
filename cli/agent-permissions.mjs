import {CORE} from "../linkcore.js";
import {permissionMcpTools,validScope} from "../agent-permission-policy.js";
import {createMcpChannel} from "../agent-channel.js";
import {createInterface} from "node:readline";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
const C=CORE.agentAPI.permissionPolicy;
export function createPermissionClient({scope,token,fetcher=fetch}){
 if(!validScope(scope)||typeof token!=="string"||!token)throw Error("scope_and_user_token_required");
 return async(action,extra={})=>{
 if(!C.actions.includes(action))throw Error("invalid_action");const start=performance.now(),payload=JSON.stringify({...extra,scope,action});let status=null,bytes=Buffer.byteLength(payload),ok=false,trace=null;const chainId=crypto.randomUUID();
 try{const r=await fetcher(CORE.apiOrigin+C.path,{method:"POST",redirect:"error",signal:AbortSignal.timeout(C.timeoutMs),headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:payload});status=r.status;const raw=await r.text();bytes+=Buffer.byteLength(raw);const v=JSON.parse(raw);if(typeof v.trace==="string"&&/^[0-9a-f-]{36}$/i.test(v.trace))trace=v.trace;if(!r.ok)throw Error("http_"+status);ok=true;return v}
 finally{const ms=Math.round(performance.now()-start);process.stderr.write(JSON.stringify({kind:ok?"http":"error",event:"permission_"+action,chainId,trace,status,ok,durationMs:ms,bytes,KBps:ms>0?Math.round(bytes/1024*1000/ms):null})+"\n")}
 };
}
export function permissionMcp(client){const api={tools:permissionMcpTools,async call(name,args={}){if(!args||typeof args!=="object"||Array.isArray(args))throw Error("invalid_arguments");if(name==="permission_status"&&!Object.keys(args).length)return client("status");if(name==="permission_preview"&&Object.keys(args).length===1&&Array.isArray(args.requests))return client("preview",{requests:args.requests});throw Error("invalid_operation")}};return createMcpChannel(api,api.tools)}
async function main(){
 const [scope,action,file]=process.argv.slice(2),client=createPermissionClient({scope,token:process.env.CLUSTER_NOTE_USER_TOKEN});
 if(action==="mcp"){const channel=permissionMcp(client);for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity,terminal:false})){let msg;try{msg=JSON.parse(line)}catch{process.stdout.write(JSON.stringify({jsonrpc:"2.0",id:null,error:{code:-32700,message:"Parse error"}})+"\n");continue}const r=await channel.dispatch(msg);if(r)process.stdout.write(JSON.stringify(r)+"\n")}return}
 if(!C.actions.includes(action))throw Error("usage_scope_status_list_save_preview_audit_reset_mcp");
 const extra=["save","preview","reset"].includes(action)?JSON.parse(await readFile(file,"utf8")):{};
 if(action==="reset"&&(extra?.confirm!==true||!Number.isSafeInteger(extra.revision)))throw Error("reset_confirmation_required");
 console.log(JSON.stringify(await client(action,extra),null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error("permission_command_failed");process.exitCode=1});
