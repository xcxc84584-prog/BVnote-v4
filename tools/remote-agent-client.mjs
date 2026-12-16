import {REMOTE_AGENT as C,TRANSFER_PROFILE as P,parseRemoteMessage,validRemoteId,validRemoteCredential} from "../remote-agent-protocol.js";
// Preserve bounded machine-readable native errors without leaking exception messages or paths.
export const remoteErrorCode=e=>typeof e?.code==="string"&&/^[a-zA-Z0-9_]{1,64}$/.test(e.code)?e.code:"operation_failed";
export function createRemoteClient({endpoint,owner,deviceId,credential,call,record=()=>{},onDisconnect=()=>{},onPolicy=()=>{},recovery=false,WebSocketImpl=globalThis.WebSocket}){
 const url=new URL(endpoint);
 if(url.protocol!=="wss:"||url.username||url.password||url.search||url.hash||typeof owner!=="string"||!owner||owner.length>160||!validRemoteId(deviceId)||!validRemoteCredential(credential))throw Error("invalid_remote_config");
 if(recovery)url.searchParams.set("recovery","1");
 url.searchParams.set("owner",owner);url.searchParams.set("device",deviceId);url.searchParams.set("capacity",String(P.revision));
 let socket=null,retry=null,heartbeat=null,handshake=null,closed=false,delay=C.reconnectMinMs,lastSeen=0,active=0,pingAt=0;
 const interval=recovery?C.recoveryHeartbeatMs:C.heartbeatMs;
 const emit=(event,extra={})=>record({event,...extra});
 function drop(ws,reason="device_offline",revoked=false){
  if(socket!==ws)return;
  socket=null;clearInterval(heartbeat);clearTimeout(handshake);try{emit("remote_agent_disconnected")}catch{}try{onDisconnect(reason)}catch{}
  if(revoked){closed=true;return}
  try{ws.close()}catch{}schedule();
 }
 function connect(){
  if(closed)return;
  let ws;try{ws=new WebSocketImpl(url,["cluster-remote-v1","credential."+credential])}catch{schedule();return}
  socket=ws;handshake=setTimeout(()=>{if(socket===ws&&ws.readyState!==1)drop(ws,"connect_timeout")},C.taskTimeoutMs);
  ws.addEventListener("open",()=>{if(socket!==ws||closed)return;clearTimeout(handshake);lastSeen=Date.now();pingAt=0;emit("remote_agent_connected");const ping=()=>{if(socket!==ws)return;if(ws.readyState!==1){drop(ws,"transport_error");return}if(Date.now()-lastSeen>interval*3){drop(ws,"heartbeat_timeout");return}try{if(!pingAt)pingAt=Date.now();ws.send(JSON.stringify({version:C.version,type:"ping"}))}catch{drop(ws,"send_failed")}};ping();heartbeat=setInterval(ping,interval)});
  ws.addEventListener("message",async event=>{
   if(socket!==ws||closed)return;
   let m;try{m=parseRemoteMessage(event.data)}catch{drop(ws,"transport_error");return}
   lastSeen=Date.now();if(m.type==="pong"){delay=C.reconnectMinMs;if(pingAt)emit("remote_agent_heartbeat",{durationMs:lastSeen-pingAt});pingAt=0;return;}
   if(m.type==="policy"&&recovery){try{onPolicy(m)}catch{drop(ws,"invalid_policy")}return}
   if(m.type!=="task"){drop(ws,"invalid_message");return}
   const start=Date.now();let ok=false,value;
   if(active>=C.maxPending)value={error:"task_busy"};
   else{active++;try{value=await call(m.operation,m.arguments,m.id);ok=true}catch(e){value={error:remoteErrorCode(e)}}finally{active--}}
   if(socket!==ws||closed||ws.readyState!==1)return;
   let result;try{result=JSON.stringify({version:C.version,type:"result",id:m.id,ok,value})}catch{ok=false}
   if(!result||new TextEncoder().encode(result).length>C.maxMessageBytes){ok=false;result=JSON.stringify({version:C.version,type:"result",id:m.id,ok:false,value:{error:"result_too_large"}})}
   try{ws.send(result)}catch{drop(ws,"transport_error");return}
   const durationMs=Date.now()-start,bytes=new TextEncoder().encode(result).length;emit("remote_agent_task",{trace:m.id,operation:m.operation,ok,durationMs,bytes,KBps:durationMs>0?Math.round(bytes/1024*1000/durationMs):null,active,capacity:C.maxPending});
  });
  ws.addEventListener("error",()=>drop(ws,"transport_error"));
  ws.addEventListener("close",event=>drop(ws,event.reason,event.code===1008&&event.reason==="grant_revoked"));
 }
 function schedule(){if(closed||retry)return;retry=setTimeout(()=>{retry=null;connect()},Math.floor(Math.min(C.reconnectMaxMs,delay)*(0.75+Math.random()*0.25)));delay=Math.min(delay*2,C.reconnectMaxMs)}
 connect();
 return {close(){closed=true;clearTimeout(retry);clearInterval(heartbeat);clearTimeout(handshake);const ws=socket;socket=null;try{onDisconnect("closed")}catch{}try{ws?.close()}catch{}},online:()=>socket?.readyState===1};
}
