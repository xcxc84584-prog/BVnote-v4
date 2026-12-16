const str={type:"string"},num={type:"integer"},bool={type:"boolean"};
const scope={root:str,path:str};
// Shared capacity profile. Version 1 peers retain the original transport limits.
export const TRANSFER_PROFILE=Object.freeze({revision:2,parallel:8,benchmarkCount:32,legacy:Object.freeze({frameBytes:65536,fsBytes:32768,repoBytes:24576,pending:16}),frameBytes:131072,fsBytes:65536,repoBytes:49152,pending:32});
export const REPOSITORY_AGENT=Object.freeze({markerFile:".cluster-note-agent-root.json",fileBytes:TRANSFER_PROFILE.repoBytes,textChars:8000,
 schemas:Object.freeze({repo_context:{},repo_list:{...scope,offset:num},repo_entries:{...scope,offset:num},repo_read:{...scope,id:str,offset:num},repo_read_attachment:{...scope,id:str,offset:num,length:num},repo_rag_read:{...scope,id:str,offset:num,version:str},repo_rag_search:{...scope,id:str,query:str,offset:num,limit:num,version:str},repo_rag_json_summary:{...scope,id:str,pointer:str,groupBy:str,version:str},repo_comment:{...scope,text:str},repo_upload:{...scope,name:str,mime:str,content:str},repo_upload_start:{...scope,name:str,mime:str,total:num,sha256:str},repo_upload_chunk:{...scope,session:str,offset:num,content:str,sha256:str},repo_upload_status:{...scope,session:str},repo_upload_finish:{...scope,session:str},repo_upload_abort:{...scope,session:str},repo_delete:{...scope,id:str,version:str,confirm:bool}}),
 required:Object.freeze({repo_context:[],repo_list:[],repo_entries:[],repo_read:["id"],repo_read_attachment:["id"],repo_rag_read:["id"],repo_rag_search:["id","query"],repo_rag_json_summary:["id"],repo_comment:["text"],repo_upload:["name","mime","content"],repo_upload_start:["name","mime","total","sha256"],repo_upload_chunk:["session","offset","content","sha256"],repo_upload_status:["session"],repo_upload_finish:["session"],repo_upload_abort:["session"],repo_delete:["id","version","confirm"]}),
 permissions:Object.freeze({repo_context:"read",repo_list:"read",repo_entries:"read",repo_read:"read",repo_read_attachment:"read",repo_rag_read:"read",repo_rag_search:"read",repo_rag_json_summary:"read",repo_comment:"write",repo_upload:"write",repo_upload_start:"write",repo_upload_chunk:"write",repo_upload_status:"write",repo_upload_finish:"write",repo_upload_abort:"write",repo_delete:"trash"})
});
// Shared path gateway schemas: every operation still uses Local Agent VU.
export const PATH_AGENT=Object.freeze({
 schemas:Object.freeze({env_list:{},env_add:{path:str,alias:str},env_remove:{alias:str},fs_upload_start:{path:str,total:num,sha256:str,version:str},fs_upload_status:{session:str},fs_upload_chunk:{session:str,offset:num,content:str,sha256:str},fs_upload_finish:{session:str},fs_upload_abort:{session:str},fs_rag_read:{path:str,offset:num,version:str},fs_rag_search:{path:str,query:str,offset:num,limit:num,version:str},fs_rag_json_summary:{path:str,pointer:str,groupBy:str,version:str},fs_list:{path:str,offset:num},fs_stat:{path:str},fs_read:{path:str,offset:num,length:num,encoding:str},fs_create:{path:str,content:str,encoding:str},fs_write:{path:str,content:str,encoding:str,version:str},fs_mkdir:{path:str},fs_delete:{path:str,version:str,confirm:bool}}),
 required:Object.freeze({env_list:[],env_add:["path"],env_remove:["alias"],fs_upload_start:["path","total","sha256"],fs_upload_status:["session"],fs_upload_chunk:["session","offset","content","sha256"],fs_upload_finish:["session"],fs_upload_abort:["session"],fs_rag_read:["path"],fs_rag_search:["path","query"],fs_rag_json_summary:["path"],fs_list:["path"],fs_stat:["path"],fs_read:["path"],fs_create:["path","content"],fs_write:["path","content","version"],fs_mkdir:["path"],fs_delete:["path","version","confirm"]}),
 permissions:Object.freeze({env_list:"read",env_add:"read",env_remove:"read",fs_upload_start:"write",fs_upload_status:"write",fs_upload_chunk:"write",fs_upload_finish:"write",fs_upload_abort:"write",fs_rag_read:"read",fs_rag_search:"read",fs_rag_json_summary:"read",fs_list:"read",fs_stat:"read",fs_read:"read",fs_create:"write",fs_write:"write",fs_mkdir:"write",fs_delete:"trash"})
});
// Remote Agent protocol: versioned, bounded, with an internal full-grant dispatch.
export const REMOTE_AGENT=Object.freeze({
 version:1, deviceActions:Object.freeze({list:"list",issue:"issue",revoke:"revoke",reset:"reset"}), resetEvent:"remote_device_reset", paths:Object.freeze({device:"/user/remote-device",connect:"/remote-agent/connect",task:"/user/remote-agent/task",status:"/user/remote-agent/status",localConnect:"/v1/control/remote-connect",localDisconnect:"/v1/control/remote-disconnect"}), maxMessageBytes:TRANSFER_PROFILE.frameBytes,pathChunkBytes:TRANSFER_PROFILE.fsBytes, heartbeatMs:20000, recoveryHeartbeatMs:5000, reconnectMinMs:1000,
 reconnectMaxMs:30000,statusBatch:6,defaultGrantMinutes:60, taskTimeoutMs:30000, maxPending:TRANSFER_PROFILE.pending,
 credentialBytes:32, maxGrantMinutes:1440,
 operations:Object.freeze(["workspace_roots","ps_status","ps_execute","ps_execute_full","ps_task_status","ps_task_output","ps_cancel","ps_history","ps_session_list","ps_session_close",...Object.keys(REPOSITORY_AGENT.schemas),...Object.keys(PATH_AGENT.schemas)])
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
 if(m.type==="policy"&&Number.isSafeInteger(m.revision)&&m.revision>=0&&typeof m.policy?.enabled==="boolean"&&Array.isArray(m.policy.rules))return {version:m.version,type:m.type,revision:m.revision,policy:m.policy};
 if(!validRemoteId(m.id))throw Error("invalid_task_id");
 if(m.type==="task"){
  if(!REMOTE_AGENT.operations.includes(m.operation)||!m.arguments||typeof m.arguments!=="object"||Array.isArray(m.arguments))throw Error("invalid_operation");
  return {version:m.version,type:m.type,id:m.id,operation:m.operation,arguments:m.arguments};
 }
 if(m.type==="result"&&typeof m.ok==="boolean")return {version:m.version,type:m.type,id:m.id,ok:m.ok,value:m.value};
 throw Error("invalid_message_type");
}
