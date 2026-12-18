import {CORE} from "./linkcore.js?v=0159";
import {createPathApprovalDialog} from "./path-approval-ui.js?v=0159";
const {REPOSITORY_AGENT}=await import("./remote-agent-protocol.js?v="+CORE.version.replaceAll(".",""));
const {selectedAgentRepo,verifyAgentPath,clearMissingAgentRepository}=await import("./plugin-repository-picker.js?v="+CORE.version.replaceAll(".",""));
const A=CORE.agentAPI,C=A.permissionPolicy;
export function createPathControlClient({context,loginCredential,recoverLogin,record=()=>{},glyph,fetcher=fetch}){
 let session=null,timer=null,epoch=0,running=false,dirty=false,approval=null;
 const scopeOf=c=>Object.hasOwn(c,"pathScope")?c.pathScope:c.scope;
 const active=s=>{const c=context();return session===s&&c.user?.sub===s.owner&&scopeOf(c)?.id===s.scope&&c.localRoot===s.root};
 const dialog=createPathApprovalDialog({record,glyph,active:()=>!!session&&active(session)&&!!approval&&document.visibilityState==="visible"});
 async function post(s,action,body={},chainId){
 const start=performance.now();let status=null,bytesIn=0,bytesOut=0,ok=false;
 try{const payload=JSON.stringify(body);bytesIn=new TextEncoder().encode(payload).length;
 const res=await fetcher("http://127.0.0.1:"+s.port+"/v1/control/"+action,{method:"POST",mode:"cors",credentials:"omit",cache:"no-store",redirect:"error",targetAddressSpace:"loopback",headers:{Authorization:"Bearer "+s.token,"Content-Type":"application/json"},body:payload,signal:AbortSignal.timeout(action===A.workspaceUI.endpoint&&body.operation===A.workspaceUI.methods["root.pick"]?A.workspaceUI.explorer.pickerTimeoutMs+C.timeoutMs:action===A.workspaceUI.endpoint&&body.operation===A.workspaceUI.methods["root.locations"]?A.workspaceUI.explorer.locationsTimeoutMs:C.timeoutMs)});status=res.status;const raw=await res.text();bytesOut=new TextEncoder().encode(raw).length;if(!res.ok){let code="control_http";try{const v=JSON.parse(raw).error;if(typeof v==="string"&&/^[a-z_]{1,50}$/.test(v))code=v}catch{}throw Error(code)}const value=JSON.parse(raw);
 if(value?.error||value?.ok===false||action==="sync"&&Object.hasOwn(value,"mainRepository")&&value.mainRepository!==body.mainRepository)throw Error("control_rejected");
 ok=true;return value;
 }finally{const durationMs=Math.round(performance.now()-start);record("http",action===A.workspaceUI.endpoint?A.workspaceUI.events.http:"path_control_http",{chainId,operation:action,status,ok,durationMs,bytesIn,bytesOut,KBps:durationMs>0?(bytesIn+bytesOut)*1000/1024/durationMs:undefined})}
 }
 async function disconnect(){const s=session;session=null;epoch++;clearTimeout(timer);timer=null;approval=null;dialog.cancel();dirty=false;if(s)try{await post(s,"disconnect")}catch{}}
 async function refresh(s,pair){
 let c=await loginCredential(s.owner);if(!c?.token)c=await recoverLogin(s.owner);if(!active(s)||!c?.token)throw Error("unauthorized");
 const res=await fetcher(CORE.apiOrigin+C.path,{method:"POST",cache:"no-store",redirect:"error",headers:{Authorization:"Bearer "+c.token,"Content-Type":"application/json"},body:JSON.stringify({scope:s.scope,action:"list"}),signal:AbortSignal.timeout(C.timeoutMs)});
 if(!active(s))throw Error("context_changed");if(!res.ok){let code="policy_unavailable";try{const v=await res.json();if(typeof v.error==="string"&&/^[a-z_]{1,50}$/.test(v.error))code=v.error}catch{}throw Object.assign(Error(code),{status:res.status,stage:"permission_sync"})}const b=await res.json();if(!active(s))throw Error("context_changed");
 if(!Number.isSafeInteger(b.revision)||!b.policy)throw Error("invalid_policy");
 if(s.revision!==b.revision){approval=null;dialog.cancel()}
 if(pair&&!pair.valid())throw Error("context_changed");
 const sent=performance.now();
 let mainRepository=pair?.path??(selectedAgentRepo(context())?.ids.join("/")||null);
 if(mainRepository&&!pair){const current=context(),selected=selectedAgentRepo(current);try{await verifyAgentPath(current,{ids:selected.ids,path:mainRepository})}catch(e){if(!active(s))throw Error("context_changed");if(e.name==="NotFoundError"||["repoInvalid","mismatch"].includes(e.message)){clearMissingAgentRepository(current,mainRepository);record("ui","agent_repository_binding_invalid",{ok:false,reason:"repository_not_found"})}else record("ui","agent_repository_binding_invalid",{ok:false,reason:"repository_unverified"});mainRepository=null}if(!active(s))throw Error("context_changed");if(mainRepository&&selectedAgentRepo(context())?.ids.join("/")!==mainRepository)mainRepository=null}
 const ack=await post(s,"sync",{owner:s.owner,scope:s.scope,revision:b.revision,policy:b.policy,rootMarker:s.marker,rootName:s.root?.name||null,mainRepository,...(b.transferSettings?{transferSettings:b.transferSettings}:{})},pair?.chainId);if(!active(s))throw Error("context_changed");if(ack.revision!==b.revision)throw Error("revision_conflict");if(pair&&(ack.mainRepository!==mainRepository||!pair.valid()))throw Error("context_changed");
 s.validUntil=sent+C.timeoutMs;
 s.revision=b.revision;s.mainRepository=mainRepository;s.instance=typeof ack.processInstance==="string"&&/^[a-f0-9-]{36}$/i.test(ack.processInstance)?ack.processInstance:null;document.dispatchEvent(new Event("agentrepositorysync"));
 }
 // Serialize explicit repository changes with the existing policy poll.
 async function pair(path,valid,commit,chainId){
  const s=session;
  if(!s||!active(s)||s.revision<0)throw Error("local_unavailable");
  if(s.pairing)throw Error("pair_busy");
  s.pairing=true;
  try{
   await s.polling;
   if(!active(s)||!valid())throw Error("context_changed");
   clearTimeout(timer);
   await refresh(s,{path,valid,chainId});
   if(!active(s)||!valid())throw Error("context_changed");
   return commit();
  }finally{
   s.pairing=false;
   if(active(s))changed();
  }
 }
 function poll(initial=false){
  const s=session;
  if(!s||s.pairing)return;
  return s.polling=runPoll(initial);
 }
 async function runPoll(initial=false){
 const s=session;if(!s||running)return;if(!active(s)){await disconnect();return}running=true;const id=epoch;
 try{await refresh(s);if(!active(s)||id!==epoch)return;const b=await post(s,"list");if(!active(s)||id!==epoch)return;
 if(approval&&!b.requests?.some(x=>x.id===approval.id)){approval=null;dialog.cancel()}
 if(document.visibilityState==="visible"&&!approval&&Array.isArray(b.requests)&&b.requests.length){const request=b.requests[0];approval=request;void dialog.ask(request).then(async approved=>{if(session!==s||approval!==request)return;approval=null;if(!active(s))return;try{await post(s,"decide",{id:request.id,approved})}catch{await disconnect()}})}
 }catch(e){if(session===s){s.revision=-1;s.validUntil=0;s.instance=null;approval=null;dialog.cancel();document.dispatchEvent(new Event("localagentoffline"))}if(initial)throw e}finally{running=false;if(session){clearTimeout(timer);timer=setTimeout(poll,dirty?0:Math.floor(C.timeoutMs/3));dirty=false}}
 }
 async function connect({port,token}){const c=context(),scope=scopeOf(c);if(!c.user?.sub||!scope?.id||!Number.isInteger(port)||port<CORE.agentAPI.localPS.minPort||port>CORE.agentAPI.localPS.maxPort||!/^[a-f0-9]{64}$/.test(token))throw Error("invalid_control_connection");await disconnect();const s={owner:c.user.sub,scope:scope.id,root:c.localRoot,port,token,revision:-1,marker:null};session=s;if(s.root){try{const h=await s.root.getFileHandle(REPOSITORY_AGENT.markerFile,{create:true});let marker=null;try{const file=await h.getFile();if(file.size<=C.maxBodyBytes){const v=JSON.parse(await file.text());if(v.owner===s.owner&&typeof v.marker==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v.marker))marker=v.marker}}catch{}if(!active(s))return false;if(!marker){marker=crypto.randomUUID();const w=await h.createWritable();try{await w.write(JSON.stringify({owner:s.owner,marker}));await w.close()}catch(e){await w.abort().catch(()=>{});throw e}}if(active(s))s.marker=marker}catch{record("storage","repository_agent_binding",{ok:false})}}if(!active(s)){if(session===s)await disconnect();return false}await poll(true);return session===s&&s.revision>=0}
 function changed(){if(!session)return;dirty=true;approval=null;dialog.cancel();clearTimeout(timer);if(!running)void poll()}
 document.addEventListener("agentmainrepochange",changed);
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState!=="visible"){approval=null;dialog.cancel()}if(session)changed()});window.addEventListener("pagehide",()=>{clearTimeout(timer);approval=null;dialog.cancel()});window.addEventListener("pageshow",changed);
 async function cloudTransfer(s,method,args,chainId){const start=performance.now();let status=null,ok=false,bytesIn=0,bytesOut=0;try{let c=await loginCredential(s.owner);if(!c?.token)c=await recoverLogin(s.owner);if(!active(s)||!c?.token)throw Error("unauthorized");const body=JSON.stringify({action:method==="transfer.settings.status"?"status":"configure",...args});bytesIn=new TextEncoder().encode(body).length;const res=await fetcher(CORE.apiOrigin+A.transferSettings.path,{method:"POST",cache:"no-store",redirect:"error",headers:{Authorization:"Bearer "+c.token,"Content-Type":"application/json"},body,signal:AbortSignal.timeout(C.timeoutMs)});status=res.status;const raw=await res.text();bytesOut=new TextEncoder().encode(raw).length;if(!res.ok||!active(s))throw Error("transfer_settings_unavailable");const v=JSON.parse(raw);if(!Number.isSafeInteger(v.revision)||!Number.isSafeInteger(v.throughputMiB)||!A.transferSettings.limitsMiB.includes(v.limitMiB))throw Error("invalid_response");ok=true;let localSyncPending=false;try{await post(s,A.workspaceUI.endpoint,{operation:"transfer.settings.sync",args:{throughputMiB:v.throughputMiB,limitMiB:v.limitMiB,revision:v.revision}},chainId)}catch{localSyncPending=true;record("error",A.workspaceUI.events.action,{chainId,operation:"transfer.settings.sync",ok:false})}if(!active(s))throw Error("context_changed");return {...v,localSyncPending}}finally{record("http",A.workspaceUI.events.http,{chainId,operation:method,status,ok,durationMs:Math.round(performance.now()-start),bytesIn,bytesOut})}}
 async function workspaceRequest(method,args={},chainId){const s=session;if(!s||!active(s)||s.revision<0)throw Error("local_unavailable");const operation=A.workspaceUI.methods[method];if(!Object.hasOwn(A.workspaceUI.methods,method))throw Error("invalid_operation");if(method==="transfer.settings.status"||method==="transfer.settings.configure")return cloudTransfer(s,method,args,chainId);const execute=method==="chat.ps_execute",read=method==="ps.audit.list"||method==="chat.ps_status"||method==="chat.ps_task_status"||method==="chat.ps_task_output"||method==="chat.ps_history"||method==="chat.ps_session_list";
 const pro=execute?context().proPSLocation:null;const payload={operation,args:execute?{...args,requestId:crypto.randomUUID(),...(pro?{proLocation:pro}:{})}:args};
 for(let attempt=0;;attempt++){try{const result=await post(s,A.workspaceUI.endpoint,payload,chainId);if(!active(s))throw Error("context_changed");return result}catch(e){
  // Only retry transport failures. Never retry a denied command or extend a grant.
  if(!(execute||read)||attempt>=2||!active(s)||!["TypeError","TimeoutError","AbortError"].includes(e?.name))throw e;
  await new Promise(resolve=>setTimeout(resolve,300*2**attempt));if(!active(s)||s.revision<0)throw Error("local_unavailable");
 }}}
 return {connect,disconnect,changed,pair,workspaceRequest,instance:()=>session&&active(session)&&performance.now()<session.validUntil?session.instance:null,matched:path=>!!session&&active(session)&&session.revision>=0&&performance.now()<session.validUntil&&session.mainRepository===path,connected:()=>!!session&&session.revision>=0&&active(session)&&performance.now()<session.validUntil};
}
