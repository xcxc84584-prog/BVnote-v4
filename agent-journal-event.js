import {CORE} from "./linkcore.js?v=0159";
import {commitReason,commitDiagnosticEvent} from "./commit-diagnostics.js?v=0159";
// Only fixed event identifiers and validated UUIDs enter the existing 100-character server event field.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const C=CORE.agentAPI.permissionPolicy,E=C.events;
const P=CORE.agentAPI.localPS;
const events=new Set([...Object.values(P.events),...Object.values(E),"agent_render","agent_view_switch","agent_http_start","agent_drive_request","agent_response_invalid","agent_worker_trace","agent_token_dialog","agent_token_dialog_close","agent_token_copy","agent_capability_issued"]);
const outcomes=new Set(["timeout","abort","network_error"]);
export function encodeAgentJournalEvent({event,chainId,requestId,trace,outcome,operation,bytesIn,bytesOut,KBps}){if(!events.has(event)||!UUID.test(chainId??""))return null;const parts=[event,chainId];if(event===E.edit&&C.editOperations.includes(operation))parts.push(operation);if(event===E.http||event===P.events.http){if(C.actions.includes(operation)||event===P.events.http&&["download","pair","remote"].includes(operation))parts.push(operation);for(const [prefix,n] of [["i",bytesIn],["o",bytesOut],["k",KBps]])if(Number.isSafeInteger(n)&&n>=0){const value=prefix+n.toString(36);if(parts.join(":").length+1+value.length<=C.logEventMax)parts.push(value)}}else if((event===E.trace||event===P.events.trace||event==="agent_worker_trace")&&UUID.test(trace??""))parts.push(trace);else if(UUID.test(requestId??""))parts.push(requestId);if((outcomes.has(outcome)||(Object.values(E).includes(event)||Object.values(P.events).includes(event))&&(C.outcomes.includes(outcome)||Object.values(P.events).includes(event)&&P.pairOutcomes.includes(outcome)))&&parts.join(":").length+1+outcome.length<=C.logEventMax)parts.push(outcome);return parts.join(":")}


const storageEvents=new Set([commitDiagnosticEvent,"storage_select","storage_auth_verify","storage_root_resolve","storage_manifest_read","storage_index_load","storage_ui_render","storage_ready","storage_switch","storage_http","storage_trace","storage_management_probe","storage_cancel_requested","storage_cancel_complete","local_commit","commit_batch_prepare","cloud_commit","cloud_commit_retry","sync_pull","attachment_transfer","attachment_progress","tsac_sync_start","tsac_sync_end","tsac_stage_prepare","tsac_stage_pull","tsac_stage_push","tsac_stage_finish","tsac_dialog_open","tsac_dialog_result","tsac_snapshot_scan","tsac_workspace_refresh","tsac_attachment_read","tsac_local_rewrite","tsac_conflict_resolve","tsac_conflict_open","tsac_cancel_requested","tsac_cancel_complete","tsac_push_background","tsac_push_reopen","tsac_mirror_prepare","tsac_mirror_import","tsac_mirror_connect","tsac_mirror_phase"]);
export function encodeStorageJournalEvent({event,chainId,requestId,trace,bytesIn,bytesOut,KBps,operation,reason}){if(!storageEvents.has(event)||!UUID.test(chainId??""))return null;const parts=[event,chainId];if(event===commitDiagnosticEvent)parts.push(commitReason(reason));if(event==="storage_trace"&&UUID.test(trace??""))parts.push(trace);else if(event==="storage_http"&&UUID.test(requestId??""))parts.push(requestId);if(event==="storage_http"){if(typeof operation==="string"&&/^(status|metadata|list|read|write|create|mkdir|trash|download_chunk|upload_start|upload_status|upload_chunk|commit|changes|batch|tsac_capabilities)$/.test(operation)&&parts.join(":").length+1+operation.length<=100)parts.push(operation);for(const n of [bytesIn,bytesOut,KBps]){if(!Number.isSafeInteger(n)||n<0)break;const value=n.toString(36);if(parts.join(":").length+1+value.length>100)break;parts.push(value)}}return parts.join(":")}

const autonomyEvents=new Set(["ai_limit_change","ai_limit_restore","ai_loop_protection_disabled","ai_turn_start","ai_round_start","ai_agent_respond","ai_model_response","ai_tool_result","ai_limit_reached","ai_turn_error","ai_turn_finalize","ai_output_continuation","ai_context_compacted"]);
export function encodeAutonomyEvent({event,chainId,level,round,calls,previousLevel,reason,outcome,KBps,inputTokens,outputTokens}){
 if(!autonomyEvents.has(event))return null;
 const parts=[event];if(UUID.test(chainId??""))parts.push(chainId);
 for(const [key,n] of [["l",level],["r",round],["c",calls],["p",previousLevel],["k",KBps],["i",inputTokens],["o",outputTokens]])if(Number.isSafeInteger(n)&&n>=0)parts.push(key+n.toString(36));
 for(const v of [reason,outcome])if(typeof v==="string"&&/^[a-z_]{1,32}$/.test(v)&&parts.join(":").length+v.length+1<=100)parts.push(v);
 while(parts.join(":").length>100)parts.pop();
 return parts.join(":");
}

const backupEvents=new Set(["repository_backup_download","repository_backup_upload","repository_backup_stage","repository_backup_http","repository_backup_mode","repository_backup_retry"]);
const backupStages=new Set(["manifest","scan","hash","plan","transfer","metadata","stage","verify","publish","rollback","index","incoming","original","remove","status","list","begin","missing","chunk","entry","read","batch","commit","abort","upload","download"]);
const backupCodes=new Set(["checksum","source_changed","write_verify","rollback_verify","backup_recovery","backup_limit","invalid_manifest","invalid_entry","invalid_parent","path_collision","incremental_conflict","revision_changed","backup_busy","invalid_session","missing_chunk","invalid_checkpoint","backup_network","mismatch","no_backup","invalid_batch","invalid_backup_request","account_check_failed","member_required","account_blocked","NotReadableError","NotFoundError","NotAllowedError","NoModificationAllowedError","QuotaExceededError","InvalidStateError","SecurityError","TypeMismatchError","UnknownError","AbortError","TimeoutError","TypeError","unknown_error"]);
export function encodeBackupJournalEvent({event,chainId,stage,code,operation,item,fileId}){if(!backupEvents.has(event)||!UUID.test(chainId??""))return null;const parts=[event,chainId];for(const v of [backupStages.has(operation)?operation:null,backupStages.has(stage)&&stage!==operation?stage:null,backupCodes.has(code)?code:null,Number.isSafeInteger(item)&&item>0?"i"+item.toString(36):null,typeof fileId==="string"&&/^[a-f0-9]{8}$/.test(fileId)?fileId:null])if(v&&parts.join(":").length+v.length+1<=100)parts.push(v);return parts.join(":")}

// The remote journal accepts only 100 ASCII characters. Never forward labels,
// message text, paths, credentials or free-form error descriptions.
const studyEvents=new Set([
 "learning.repo.list","learning.map.open","learning.map.restore","learning.map.mode.change",
 "learning.map.gesture.end","learning.map.arrange","learning.map.undo","learning.node.create",
 "learning.node.rename","learning.node.copy","learning.node.move","learning.node.link",
 "learning.attachment.directory","learning.attachment.append","learning.attachment.remove","learning.attachment.batch.download","learning.attachment.batch.select","learning.attachment.guard","learning.attachment.file.menu","learning.attachment.file.rename","learning.attachment.file.details","learning.attachment.file.edit","learning.attachment.read","learning.attachment.cleanup","learning.attachment.gallery","learning.attachment.gallery.step","learning.node.delete","learning.attachment.create","learning.attachment.view","learning.attachment.download","learning.chat.open","learning.chat.navigate","learning.chat.return_map",
 "mcp.pair.detect","mcp.pair.prompt","mcp.pair.confirm","mcp.pair.cancel","mcp.pair.request",
 "mcp.pair.commit","mcp.pair.fail","mcp.config.open","path_control_http"
]);
export function encodeStudyEvent({event,chainId,fps,frameIntervalP95Ms,totalNodeCount,visibleNodeCount,KBps}){
 if(!studyEvents.has(event)||!UUID.test(chainId??""))return null;
 const parts=[event,chainId];
 for(const [key,value] of [["f",fps],["p",frameIntervalP95Ms],["n",totalNodeCount],["v",visibleNodeCount],["k",KBps]]){
  if(Number.isFinite(value)&&value>=0&&value<1e7)parts.push(key+Math.round(value));
 }
 return parts.join(":").slice(0,C.logEventMax);
}
