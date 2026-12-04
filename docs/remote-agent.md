# Remote Agent (PR #163)
Additive diagnostics-only transport; existing MCP storage remains unchanged.
Apply server/migrations/remote-devices.sql before Worker deployment; Wrangler provisions REMOTE_AGENT.
POST /user/remote-device with the normal user session: list, issue (deviceId, durationMinutes or null, confirm:true), revoke. Credential is returned once. Keep it private.
Start the installed agent only after local consent, with --enable-remote-agent and environment variables CLUSTER_REMOTE_OWNER and CLUSTER_REMOTE_CREDENTIAL. --enable-ps-diagnostics separately enables the existing locally time-limited fixed diagnostic commands. No new inbound port is opened. Without these flags the existing installation behaves as before.
POST /user/remote-agent/status {deviceId}; POST /user/remote-agent/task {deviceId,operation,arguments,confirm:true} for ps_execute. Both require the normal user session. No arbitrary shell commands; no automatic task replay; timeout does not imply cancellation.
The cloud credential and local pairing token are distinct security scopes. UI and automatic provisioning are not included in this commit. Connection state and pending RPCs are transient; reconnection is required after Worker restart.
