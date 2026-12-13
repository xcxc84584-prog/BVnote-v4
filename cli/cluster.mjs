#!/usr/bin/env node
import {spawnSync} from "node:child_process";
import {fileURLToPath,pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {catalog} from "../aci.js";
import {CORE} from "../linkcore.js";
const scripts={mcp:"../tools/plugin-mcp.mjs",storage:"./agent-storage.mjs",permission:"./agent-permissions.mjs",local:"../tools/local-agent.mjs"};
const help="cluster --version | perf TOOL JSON [COUNT] [PARALLEL] | aci TOOL JSON | manual | invoke CTL | invoke_batch CTL | CTL | tools | status | devices | device status DEVICE | repo <context|list|entries|read|comment|upload|send|resume|download|delete|attachment> DEVICE [JSON] [FLAGS] | rag <read|search|summary> DEVICE [JSON] | workspace roots DEVICE | ps <run|status|output|history|cancel> DEVICE [ARGS] | mcp TOOL [JSON] | storage OP [JSON] | permission SCOPE ACTION | local [ARGS]";
const need=(v)=>{if(!v)throw Error("missing_argument");return v};
const obj=v=>{const x=JSON.parse(v||"{}");if(!x||typeof x!=="object"||Array.isArray(x))throw Error("invalid_json");return x};
export function planCommand(argv){
 const [group,...args]=argv;
 if(!group||["--help","help","-h"].includes(group))return {print:help};
 if(["--version","version"].includes(group))return {print:CORE.version};
 if(Object.hasOwn(scripts,group))return {script:scripts[group],args};
 const call=(tool,data={},flags=[])=>({script:scripts.mcp,args:[tool,JSON.stringify(data),...flags]});
 if(/^[A-Za-z_][A-Za-z0-9_]*\s*(?:<|=)/.test(group)||group.startsWith("(")){if(args.length)throw Error("quote_ctl_expression");return call("invoke",{command:group})}
 if(group==="perf"){const [tool,json,count="5",parallel="1"]=args;if(!tool||args.length>4)throw Error("invalid_benchmark");return call("benchmark",{tool,args:obj(json),count:Number(count),parallel:Number(parallel)})}
 if(group==="aci"){
  const [name,value]=args;
  if(!Object.hasOwn(catalog,name)||args.length>2)throw Error("unknown_aci_command");
  return call(name,obj(value));
 }
 if(group==="manual"){if(args.length>1)throw Error("invalid_arguments");return call("manual",args[0]?{key:args[0]}:{})}
 if(group==="invoke"||group==="invoke_batch"){if(args.length!==1)throw Error("quote_ctl_expression");return call(group,{command:args[0]})}
 if(group==="tools")return call("tools/list");
 if(group==="status")return call("status");
 if(group==="devices")return call("remote_devices");
 const [action,device,...rest]=args;
 const deviceId=need(device);
 if(group==="workspace"&&action==="roots"){if(rest.length)throw Error("invalid_arguments");return call("workspace_roots",{deviceId})}
 if(group==="device"&&action==="status")return call("remote_status",{deviceId});
 if(group==="rag"){const names={read:"repo_rag_read",search:"repo_rag_search",summary:"repo_rag_json_summary"};if(!Object.hasOwn(names,action))throw Error("unknown_rag_command");return call(names[action],{...obj(rest[0]),deviceId})}
 if(group==="repo"){
 if(action==="send")return call("repo_send",{deviceId,file:need(rest[0]),...obj(rest[1])});
 if(action==="resume")return call("repo_resume",{deviceId,session:need(rest[0]),file:need(rest[1]),...obj(rest[2])});
 if(action==="download")return call("repo_download",{deviceId,id:need(rest[0]),file:need(rest[1]),...obj(rest[2])});
 const names={context:"repo_context",list:"repo_list",entries:"repo_entries",read:"repo_read",comment:"repo_comment",upload:"repo_upload",delete:"repo_delete",attachment:"repo_read_attachment",start:"repo_upload_start",chunk:"repo_upload_chunk",status:"repo_upload_status",finish:"repo_upload_finish",abort:"repo_upload_abort"};
 if(!Object.hasOwn(names,action))throw Error("unknown_repo_command");
 if(action==="comment")return call(names[action],{deviceId,text:need(rest.join(" "))});
 if(action==="context")return call(names[action],{deviceId});
 return call(names[action],{...obj(rest[0]),deviceId},rest.slice(1));
 }
 if(group==="ps"){
 if(action==="run"){if(rest.at(-1)!=="--confirm")throw Error("confirmation_required");return call("ps_execute",{deviceId,command:need(rest.slice(0,-1).join(" ")),confirm:true})}
 if(action==="status")return rest[0]?call("ps_task_status",{deviceId,id:rest[0]}):call("ps_status",{deviceId});
 if(action==="history")return call("ps_history",{deviceId});
 if(action==="cancel")return call("ps_cancel",{deviceId,id:need(rest[0])});
 if(action==="output"){const offset=Number(rest[1]||0);if(!Number.isSafeInteger(offset)||offset<0)throw Error("invalid_offset");return call("ps_task_output",{deviceId,id:need(rest[0]),offset})}
 }
 throw Error("unknown_command");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){try{const p=planCommand(process.argv.slice(2));if(p.print!==undefined)console.log(p.print);else{const r=spawnSync(process.execPath,[fileURLToPath(new URL(p.script,import.meta.url)),...p.args],{stdio:"inherit",shell:false});if(r.error)throw r.error;process.exitCode=r.status??1}}catch(e){console.error(e.message);process.exitCode=1}}
