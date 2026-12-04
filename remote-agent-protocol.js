// Remote Agent protocol: versioned, bounded, with an internal full-grant dispatch.
export const REMOTE_AGENT=Object.freeze({
 version:1, paths:Object.freeze({device:"/user/remote-device",connect:"/remote-agent/connect",task:"/user/remote-agent/task",status:"/user/remote-agent/status",localConnect:"/v1/control/remote-connect",localDisconnect:"/v1/control/remote-disconnect"}), maxMessageBytes:65536, heartbeatMs:20000, reconnectMinMs:1000,
 reconnectMaxMs:30000,maxReconnectAttempts:12,statusBatch:6,defaultGrantMinutes:60, taskTimeoutMs:30000, maxPending:16,
 credentialBytes:32, maxGrantMinutes:1440,
 operations:Object.freeze(["ps_status","ps_execute","ps_execute_full","ps_task_status","ps_task_output","ps_cancel","ps_history"])
});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const validRemoteId=v=>typeof v==="string"&&uuid.test(v);
export const validRemoteCredential=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
export function remoteGrantExpiry(minutes,now=Date.now()){
 if(minutes===null)return null;
 if(!Number.isSafeInteger(minutes)||minutes<1||minutes>REMOTE_AGENT.maxGrantMinutes)throw Error("invalid_duration");
 return now+minutes*60000;
}
export function parseRemoteMessage(raw){
 if(typeof raw!=="string"||new TextEncoder().encode(raw).length>REMOTE_AGENT.maxMessageBytes)throw Error("invalid_message_size");
 const m=JSON.parse(raw);
 if(!m||typeof m!=="object"||Array.isArray(m)||m.version!==REMOTE_AGENT.version)throw Error("invalid_protocol");
 if(m.type==="ping"||m.type==="pong")return {version:m.version,type:m.type};
 if(!validRemoteId(m.id))throw Error("invalid_task_id");
 if(m.type==="task"){
  if(!REMOTE_AGENT.operations.includes(m.operation)||!m.arguments||typeof m.arguments!=="object"||Array.isArray(m.arguments))throw Error("invalid_operation");
  return {version:m.version,type:m.type,id:m.id,operation:m.operation,arguments:m.arguments};
 }
 if(m.type==="result"&&typeof m.ok==="boolean")return {version:m.version,type:m.type,id:m.id,ok:m.ok,value:m.value};
 throw Error("invalid_message_type");
}
