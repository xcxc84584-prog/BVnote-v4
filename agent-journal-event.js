// Only fixed event identifiers and validated UUIDs enter the existing 100-character server event field.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const events=new Set(["agent_render","agent_view_switch","agent_http_start","agent_drive_request","agent_response_invalid","agent_worker_trace","agent_token_dialog","agent_token_dialog_close","agent_token_copy","agent_capability_issued"]);
const outcomes=new Set(["timeout","abort","network_error"]);
export function encodeAgentJournalEvent({event,chainId,requestId,trace,outcome}){if(!events.has(event)||!UUID.test(chainId??""))return null;const parts=[event,chainId];if(event==="agent_worker_trace"&&UUID.test(trace??""))parts.push(trace);else if(UUID.test(requestId??""))parts.push(requestId);if(outcomes.has(outcome)&&parts.join(":").length+1+outcome.length<=100)parts.push(outcome);return parts.join(":")}
