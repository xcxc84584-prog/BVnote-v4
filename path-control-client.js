import {CORE} from "./linkcore.js?v=0121";
import {createPathApprovalDialog} from "./path-approval-ui.js?v=0121";
const {REPOSITORY_AGENT}=await import("./remote-agent-protocol.js?v="+CORE.version.replaceAll(".",""));
const {selectedAgentRepo}=await import("./plugin-repository-picker.js?v="+CORE.version.replaceAll(".",""));
const A=CORE.agentAPI,C=A.permissionPolicy;
export function createPathControlClient({context,loginCredential,recoverLogin,record=()=>{},glyph,fetcher=fetch}){
 let session=null,timer=null,epoch=0,running=false,dirty=false,approval=null;
 const scopeOf=c=>Object.hasOwn(c,"pathScope")?c.pathScope:c.scope;
 const active=s=>{const c=context();return session===s&&c.user?.sub===s.owner&&scopeOf(c)?.id===s.scope&&c.localRoot===s.root};
 const dialog=createPathApprovalDialog({record,glyph,active:()=>!!session&&active(session)&&!!approval&&document.visibilityState==="visible"});
 async function post(s,action,body={},chainId){
 const start=performance.now();let status=null,bytesIn=0,bytesOut=0,ok=false;
 try{const payload=JSON.stringify(body);bytesIn=new TextEncoder().encode(payload).length;
 const res=await fetcher("http://127.0.0.1:"+s.port+"/v1/control/"+action,{method:"POST",mode:"cors",credentials:"omit",cache:"no-store",redirect:"error",targetAddressSpace:"loopback",headers:{Authorization:"Bearer "+s.token,"Content-Type":"application/json"},body:payload,signal:AbortSignal.timeout(action===A.workspaceUI.endpoint&&body.operation===A.workspaceUI.methods["root.pick"]?A.workspaceUI.explorer.pickerTimeoutMs+C.timeoutMs:action===A.workspaceUI.endpoint&&body.operation===A.workspaceUI.methods["root.locations"]?A.workspaceUI.explorer.locationsTimeoutMs:C.timeoutMs)});status=res.status;const raw=await res.text();bytesOut=new TextEncoder().encode(raw).length;if(!res.ok){let code="control_http";try{const v=JSON.parse(raw).error;if(typeof v==="string"&&/^[a-z_]{1,50}$/.test(v))code=v}catch{}throw Error(code)}ok=true;return JSON.parse(raw);
 }finally{const durationMs=Math.round(performance.now()-start);record("http",action===A.workspaceUI.endpoint?A.workspaceUI.events.http:"path_control_http",{chainId,operation:action,status,ok,durationMs,bytesIn,bytesOut,KBps:durationMs>0?(bytesIn+bytesOut)*1000/1024/durationMs:undefined})}
 }
 async function disconnect(){const s=session;session=null;epoch++;clearTimeout(timer);timer=null;approval=null;dialog.cancel();dirty=false;if(s)try{await post(s,"disconnect")}catch{}}
 async function refresh(s){
 let c=await loginCredential(s.owner);if(!c?.token)c=await recoverLogin(s.owner);if(!active(s)||!c?.token)throw Error("unauthorized");
 const res=await fetcher(CORE.apiOrigin+C.path,{method:"POST",cache:"no-store",redirect:"error",headers:{Authorization:"Bearer "+c.token,"Content-Type":"application/json"},body:JSON.stringify({scope:s.scope,action:"list"}),signal:AbortSignal.timeout(C.timeoutMs)});
 if(!res.ok||!active(s))throw Error("policy_unavailable");const b=await res.json();if(!active(s))throw Error("context_changed");
 if(!Number.isSafeInteger(b.revision)||!b.policy)throw Error("invalid_policy");
 if(s.revision!==b.revision){approval=null;dialog.cancel()}
 const mainRepository=selectedAgentRepo(context())?.ids.join("/")||null;const ack=await post(s,"sync",{owner:s.owner,scope:s.scope,revision:b.revision,policy:b.policy,rootMarker:s.marker,rootName:s.root?.name||null,mainRepository});if(ack.revision!==b.revision)throw Error("revision_conflict");s.revision=b.revision;s.mainRepository=mainRepository;document.dispatchEvent(new Event("agentrepositorysync"));
 }
 async function poll(){
 const s=session;if(!s||running)return;if(!active(s)){await disconnect();return}running=true;const id=epoch;
 try{await refresh(s);if(!active(s)||id!==epoch)return;const b=await post(s,"list");if(!active(s)||id!==epoch)return;
 if(approval&&!b.requests?.some(x=>x.id===approval.id)){approval=null;dialog.cancel()}
 if(document.visibilityState==="visible"&&!approval&&Array.isArray(b.requests)&&b.requests.length){const request=b.requests[0];approval=request;void dialog.ask(request).then(async approved=>{if(session!==s||approval!==request)return;approval=null;if(!active(s))return;try{await post(s,"decide",{id:request.id,approved})}catch{await disconnect()}})}
 }catch{if(session===s)await disconnect()}finally{running=false;if(session){clearTimeout(timer);timer=setTimeout(poll,dirty?0:Math.floor(C.timeoutMs/3));dirty=false}}
 }
 async function connect({port,token}){const c=context(),scope=scopeOf(c);if(!c.user?.sub||!scope?.id||!Number.isInteger(port)||port<CORE.agentAPI.localPS.minPort||port>CORE.agentAPI.localPS.maxPort||!/^[a-f0-9]{64}$/.test(token))throw Error("invalid_control_connection");await disconnect();const s={owner:c.user.sub,scope:scope.id,root:c.localRoot,port,token,revision:-1,marker:null};session=s;if(s.root){try{const h=await s.root.getFileHandle(REPOSITORY_AGENT.markerFile,{create:true});let marker=null;try{const file=await h.getFile();if(file.size<=C.maxBodyBytes){const v=JSON.parse(await file.text());if(v.owner===s.owner&&typeof v.marker==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v.marker))marker=v.marker}}catch{}if(!active(s))return false;if(!marker){marker=crypto.randomUUID();const w=await h.createWritable();try{await w.write(JSON.stringify({owner:s.owner,marker}));await w.close()}catch(e){await w.abort().catch(()=>{});throw e}}if(active(s))s.marker=marker}catch{record("storage","repository_agent_binding",{ok:false})}}if(!active(s)){if(session===s)await disconnect();return false}await poll();return session===s}
 function changed(){if(!session)return;dirty=true;approval=null;dialog.cancel();clearTimeout(timer);if(!running)void poll()}
 document.addEventListener("agentmainrepochange",changed);
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState!=="visible"){approval=null;dialog.cancel()}if(session)changed()});window.addEventListener("pagehide",()=>{void disconnect()});
 async function workspaceRequest(method,args={},chainId){const s=session;if(!s||!active(s)||s.revision<0)throw Error("local_unavailable");const operation=A.workspaceUI.methods[method];if(!Object.hasOwn(A.workspaceUI.methods,method))throw Error("invalid_operation");const result=await post(s,A.workspaceUI.endpoint,{operation,args},chainId);if(!active(s))throw Error("context_changed");return result}
 return {connect,disconnect,changed,workspaceRequest,matched:path=>!!session&&active(session)&&session.revision>=0&&session.mainRepository===path,connected:()=>!!session&&session.revision>=0&&active(session)};
}
