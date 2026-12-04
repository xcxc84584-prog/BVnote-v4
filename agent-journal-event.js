import {CORE} from "./linkcore.js?v=0089";
import {commitReason,commitDiagnosticEvent} from "./commit-diagnostics.js?v=0089";
// Only fixed event identifiers and validated UUIDs enter the existing 100-character server event field.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const C=CORE.agentAPI.permissionPolicy,E=C.events;
const P=CORE.agentAPI.localPS;
const events=new Set([...Object.values(P.events),...Object.values(E),"agent_render","agent_view_switch","agent_http_start","agent_drive_request","agent_response_invalid","agent_worker_trace","agent_token_dialog","agent_token_dialog_close","agent_token_copy","agent_capability_issued"]);
const outcomes=new Set(["timeout","abort","network_error"]);
export function encodeAgentJournalEvent({event,chainId,requestId,trace,outcome,operation,bytesIn,bytesOut,KBps}){if(!events.has(event)||!UUID.test(chainId??""))return null;const parts=[event,chainId];if(event===E.edit&&C.editOperations.includes(operation))parts.push(operation);if(event===E.http||event===P.events.http){if(C.actions.includes(operation)||event===P.events.http&&["download","pair"].includes(operation))parts.push(operation);for(const [prefix,n] of [["i",bytesIn],["o",bytesOut],["k",KBps]])if(Number.isSafeInteger(n)&&n>=0){const value=prefix+n.toString(36);if(parts.join(":").length+1+value.length<=C.logEventMax)parts.push(value)}}else if((event===E.trace||event===P.events.trace||event==="agent_worker_trace")&&UUID.test(trace??""))parts.push(trace);else if(UUID.test(requestId??""))parts.push(requestId);if((outcomes.has(outcome)||(Object.values(E).includes(event)||Object.values(P.events).includes(event))&&(C.outcomes.includes(outcome)||Object.values(P.events).includes(event)&&P.pairOutcomes.includes(outcome)))&&parts.join(":").length+1+outcome.length<=C.logEventMax)parts.push(outcome);return parts.join(":")}


const storageEvents=new Set([commitDiagnosticEvent,"storage_select","storage_auth_verify","storage_root_resolve","storage_manifest_read","storage_index_load","storage_ui_render","storage_ready","storage_switch","storage_http","storage_trace","storage_management_probe","storage_cancel_requested","storage_cancel_complete","local_commit","commit_batch_prepare","cloud_commit","cloud_commit_retry","sync_pull","attachment_transfer","attachment_progress","tsac_sync_start","tsac_sync_end","tsac_stage_prepare","tsac_stage_pull","tsac_stage_push","tsac_stage_finish","tsac_dialog_open","tsac_dialog_result","tsac_snapshot_scan","tsac_workspace_refresh","tsac_attachment_read","tsac_local_rewrite","tsac_conflict_resolve","tsac_conflict_open","tsac_cancel_requested","tsac_cancel_complete","tsac_push_background","tsac_push_reopen","tsac_mirror_prepare","tsac_mirror_import","tsac_mirror_connect","tsac_mirror_phase"]);
export function encodeStorageJournalEvent({event,chainId,requestId,trace,bytesIn,bytesOut,KBps,operation,reason}){if(!storageEvents.has(event)||!UUID.test(chainId??""))return null;const parts=[event,chainId];if(event===commitDiagnosticEvent)parts.push(commitReason(reason));if(event==="storage_trace"&&UUID.test(trace??""))parts.push(trace);else if(event==="storage_http"&&UUID.test(requestId??""))parts.push(requestId);if(event==="storage_http"){if(typeof operation==="string"&&/^(status|metadata|list|read|write|create|mkdir|trash|download_chunk|upload_start|upload_status|upload_chunk|commit|changes|batch|tsac_capabilities)$/.test(operation)&&parts.join(":").length+1+operation.length<=100)parts.push(operation);for(const n of [bytesIn,bytesOut,KBps]){if(!Number.isSafeInteger(n)||n<0)break;const value=n.toString(36);if(parts.join(":").length+1+value.length>100)break;parts.push(value)}}return parts.join(":")}

const autonomyEvents=new Set(["ai_limit_change","ai_limit_restore","ai_loop_protection_disabled","ai_turn_start","ai_round_start","ai_agent_respond","ai_model_response","ai_tool_result","ai_limit_reached","ai_turn_error","ai_turn_finalize"]);
export function encodeAutonomyEvent({event,chainId,level,round,calls,previousLevel,reason,outcome,KBps,inputTokens,outputTokens}){
 if(!autonomyEvents.has(event))return null;
 const parts=[event];if(UUID.test(chainId??""))parts.push(chainId);
 for(const [key,n] of [["l",level],["r",round],["c",calls],["p",previousLevel],["k",KBps],["i",inputTokens],["o",outputTokens]])if(Number.isSafeInteger(n)&&n>=0)parts.push(key+n.toString(36));
 for(const v of [reason,outcome])if(typeof v==="string"&&/^[a-z_]{1,32}$/.test(v)&&parts.join(":").length+v.length+1<=100)parts.push(v);
 while(parts.join(":").length>100)parts.pop();
 return parts.join(":");
}
