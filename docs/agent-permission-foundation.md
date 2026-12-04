# Unified authorization, phase 1
Existing Google Drive and API Key flows remain available. Plugin MCP and device pairing are explicitly not yet available. PowerShell policies are persisted drafts for the selected directory scope (or root), not verified device/room grants. No execution is enabled.
Apply server/migrations/20261204-permission-policy.sql before deploying the Worker and frontend. Release 0.0.88 invalidates the previous frontend module cache tags.
Owner-only POST /user/agent/permission-policy: scope, action, optional arguments. Actions: status, list, save (revision, policy), preview (requests), audit. Uses signed user bearer token, CAS and audit. Removed paths retain deny tombstones. Windows path matching is lexical only.
CLI (trusted operator, CLUSTER_NOTE_USER_TOKEN securely set in environment):
    node cli/agent-permissions.mjs root status
    node cli/agent-permissions.mjs root list
    node cli/agent-permissions.mjs root save policy.json
    node cli/agent-permissions.mjs root preview request.json
    node cli/agent-permissions.mjs root audit
    node cli/agent-permissions.mjs root mcp
Save example: {"revision":0,"policy":{"enabled":false,"rules":[{"path":"D:\\Workspace","mask":12,"mode":"allow","durationMinutes":60,"enabled":true}]}}
Preview example: {"requests":[{"path":"D:\\Workspace\\a.txt","mask":8}]}
Local stdio MCP exposes permission_status and permission_preview only. No remote MCP/OAuth, real device pairing or arbitrary shell execution yet. Never provide owner tokens to external services. Browser logs reuse journal and frame/HTTP performance collectors. Worker logs trace/status/duration/bytes and safe event names; policy saves write existing owner audit logs. CLI logs go to stderr. 

Pause and resume preserve the saved rule's rights, mode and original expiry; deletion removes the rule from the visible list and keeps a non-granting path tombstone to prevent fallback. A deleted path may be explicitly added again. The Plugin MCP entry is provider-neutral and manages all agent connections conceptually; remote authorization remains unavailable, and individual connections must be independently scoped. Drive remembered-verification labels require actual saved verification.

Phase 2: visible rules and hidden deny guards each have a capacity of 64. Guards are not silently evicted; re-adding an exact deleted path replaces its guard. Older unmarked disabled zero-mask rules are ambiguous and deliberately remain visible/denied until explicitly deleted. Request bodies allow 256 KiB; no schema migration. Admin log details decode permission HTTP bytes/rate and trace IDs; exported raw events are unchanged. Pending requests lock existing controls and update status without replacing the editor; successful data changes still render the relevant view.

Permission initialization: explicit owner-authenticated `reset` action with `{scope, action:"reset", revision, confirm:true}` atomically replaces only the selected scope's PowerShell policy with `{enabled:false,rules:[]}` and increments revision, retaining audit history. Ordinary saves cannot bypass deny guards. CLI: `node cli/agent-permissions.mjs root reset reset.json` with `CLUSTER_NOTE_USER_TOKEN` and JSON containing the current revision and `confirm:true`. MCP remains read-only; reset is not an agent tool. No migration required.

Safety actions disclosure is collapsed on opening the manager and after a successful reset; it retains its expanded state when refreshing or switching locale. The native details/summary controls support keyboard and assistive technology. Open/close events use shared interaction metrics and do not send extra permission API calls. Shared SVG icons have explicit dimensions in permission manager contexts, including empty states and reset confirmation.
