import {CORE} from "./linkcore.js?v=0122";
const C=CORE.workspace.psLog;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const terminal=new Set(["completed","failed","cancelled","revoked","timeout","output_limit","interrupted"]);
const fail=code=>Object.assign(Error(code),{code});
export async function writeNeonPsLog(base,row,{valid=()=>true}={}){
 const p=row?.psRecord,stamp=p?.submitted??p?.started;
 if(!row||!uuid.test(row.id||"")||p?.id!==row.id||p.type!=="powershell"||!terminal.has(p.state)||!Number.isSafeInteger(stamp)||stamp<0||!Number.isFinite(p.ended)||!Array.isArray(p.streams)||typeof p.command!=="string")throw fail("invalid_ps_record");
 const check=()=>{if(!valid())throw fail("scope_expired")};check();
 const data=JSON.stringify(row),name=String(stamp)+"-"+row.id+".json";
 const dir=await base.getDirectoryHandle(C.directory,{create:true});check();
 const file=await dir.getFileHandle(name,{create:true});check();
 const previous=await file.getFile();check();
 if(previous.size){if(await previous.text()!==data)throw fail("ps_log_conflict");check();return {id:row.id,duplicate:true}}
 const writer=await file.createWritable();try{check();await writer.write(data);check();await writer.close()}catch(e){try{await writer.abort()}catch{}throw e}
 check();const saved=await file.getFile();if(await saved.text()!==data)throw fail("ps_log_verify_failed");check();
 return {id:row.id,duplicate:false};
}
// Run via authenticated loopback. The browser only forwards a finished, redacted audit record;
// it never sends the cloud account token to the Local Agent and never repeats a PS command.
export function createNeonPsBridge({base,rootId,repoId,request,valid,record=()=>{},preflight=async()=>{}}){
 let flushing=null;const confirmed=new Set();
 const check=()=>{if(!valid())throw fail("scope_expired")};
 const invoke=async(name,parameters={})=>{check();const v=await request("neon.ps",{name,rootId,repoId,parameters});check();return v};
 async function flush(){
  if(flushing)return flushing;
  const run=async()=>{check();const data=await invoke("pending");if(!Array.isArray(data?.rows))throw fail("invalid_ps_record");
   let saved=0;for(const row of data.rows){check();try{await writeNeonPsLog(base,row,{valid});await invoke("ack",{id:row.id});confirmed.add(row.id);if(confirmed.size>CORE.agentAPI.powershellExecution.maxTasks)confirmed.delete(confirmed.values().next().value);saved++;record("storage","neon_ps_record_sync",{ok:true,trace:row.id})}catch(e){record("error","neon_ps_record_sync",{ok:false,trace:row.id,reason:e.code||e.name||"error"});throw e}}
   return {saved};
  };flushing=run().finally(()=>{flushing=null});return flushing;
 }
 return {flush,async ps(name,args={}){check();if(name==="ps_execute"){await preflight();check()}const value=await invoke(name,args);if(name==="ps_task_status"||name==="ps_history"||name==="ps_cancel"||name==="ps_execute"){try{await flush()}catch{/* Native execution succeeded independently; pending records remain on disk. */}}if(value?.id&&confirmed.has(value.id))return {...value,logState:"cloud_saved"};if(Array.isArray(value?.tasks))return {...value,tasks:value.tasks.map(t=>confirmed.has(t.id)?{...t,logState:"cloud_saved"}:t)};return value}};
}
