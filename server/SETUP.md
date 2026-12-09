# Cluster Note API setup

1. In Neon SQL Editor select cluster_note and run server/schema.sql in full.
2. From the repository root run:
   cd server
   npm install
   npx wrangler deploy
3. Existing Worker secrets DATABASE_URL, ADMIN_PASSWORD and SESSION_SECRET must already be configured. Do not commit them. Rotate any disclosed session secret.
4. Check https://cluster-note-api.xcxc84584.workers.dev/health for {"ok":true,"schema":true}.
5. APP_ORIGIN must exactly match the GitHub Pages or custom origin in wrangler.toml. Default is https://xcxc84584-prog.github.io. The project Pages path is /BVnote-v4/database/; on a root custom domain it is /database/.
6. Test administrator sign-in, user consent, Google authorization, log sync, export, retention and clearing before production release.

Remote telemetry is enabled by default at Google sign-in; users can disable it in activity journal settings. New sync starts at enrollment, not from historical pre-enrollment events. A local remembered identity cannot authenticate remote requests; users with old local sessions must sign out and sign in with Google to enable sync. The server counts authenticated log-upload API requests, not every UI action or Google SDK request. RPS is the rolling 60-second rate. Usage is client-reported foreground duration; it is not billing-grade. Detailed logs expire by cron (15-minute cadence); counters and deduplication receipts persist. Users can clear remote detailed logs while authenticated; aggregate counters remain. No document contents are intended for upload. Production privacy notice and retention/deletion policy must be reviewed before enabling real users.

Admin tokens last one hour and are held in memory. User tokens are stored only when the user chooses remember-device. Worker deploy and real Neon tests require the operator's Cloudflare account; GitHub CI alone does not verify either.

## Feedback upgrade
Run schema.sql in Neon before deploying the Worker. Feedback requires explicit submission and Google authentication, independently of journal synchronization. Verify repeated submissions, administrator access and feedback retention before production use.

## v0.0.61 mailbox migration
Run the complete idempotent schema.sql before deploying. Existing mail starts unread. Latest ratings survive mail deletion; read mail expires 24 hours after transition (cron cleanup cadence 15 minutes). Snapshots cover only synchronized records in the preceding 24 hours; receipts prevent duplicates even after deletion. Remote log clearing removes snapshots. Review privacy disclosure before production use. Test on a staging Neon database before production.

## v0.0.68 admin settings migration
Back up Neon first. Run the complete schema.sql before deploying the new Worker. The migration adds three settings columns, read_at, and cn_admin_audit, and installs a feedback body deletion guard to protect against legacy cron cleanup. Existing mail bodies are retained; bodies deleted by old versions cannot be restored by this migration. Read attachment expiry is recalculated from original read_at on setting changes; already expired attachments cannot be restored. Global admin reset deletes cn_logs, cn_perf_logs and cn_perf_latest only and records an audit event; aggregate counters, feedback bodies, ratings, attachment snapshots and dedup receipts are retained. User-initiated remote log deletion retains its existing privacy behavior. Poll interval applies to the admin log and service pages, not user telemetry collection. Deploy the new Worker before using the new admin UI. Verify /health and test on a staging Neon branch before production.

## Transfer settings migration
Before deploying a Worker with account-level transfer settings, back up Neon and run `server/migrations/20261209-transfer-settings.sql` (also included in `schema.sql`). Settings are owner-scoped; cloud upload/download reservations share the account rate, while each authorized Local Agent applies the same settings within its device. Existing provider, grant and message-frame caps remain authoritative. Arbitrary shell/network traffic and native browser file operations outside the Agent gateway are not rate-limited by this policy. Verify staging and actual USB hardware before production.

## v0.1.22 membership and native Neon repository (development)

For existing databases, apply `server/migrations/20261209-member-neon.sql` on a staging branch first. Do not clear logs beforehand: the oldest retained log initializes legacy registration time. Missing historical timestamps remain unknown. The migration is additive; the cloud content tables are independent of Drive. Membership revocation blocks future cloud operations, and administrator revocation blocks existing Neon grants. Cloud contents are intentionally retained on membership removal. Confirm storage quotas, privacy/retention policies and backup/restore before production.

CLI: obtain a time-limited Neon grant with `CN_USER_TOKEN` and `node cli/agent-storage.mjs neon-grant '{"permissions":["read","write"],"durationMinutes":15}'` (interactive confirmation). Use its token as `CN_AGENT_TOKEN` for storage calls or the MCP bearer token. The grant covers the entire member cloud root, not a single chat. `neon-grants` lists, `neon-revoke` revokes. Native PS execution and Windows disk projection are not yet supported by this grant; existing local/Drive grants are not interchangeable. OAuth consent now supports explicit Neon selection and separate provider-bound grants.

### Native Neon PS chat execution

A member can use the paired Local Agent directly from the API-key Agent chat, without a Windows mapping of the Neon repository. Existing native execution confirmation and full PowerShell grant remain mandatory. Task identity is bound to owner, cloud root and chat ID. On terminal completion, the Local Agent stores the redacted existing PS-log format in its protected local outbox (`ctl-neon-ps-outbox.json`); the active chat synchronizes it to its `powershell-log` directory and acknowledges only after content verification. An upload failure does not repeat the native command. On return to the same chat after reconnect, completed records still in the outbox are retried. The queue is bounded; if it is full, finish syncing records before executing additional tasks. An abrupt Local Agent crash during execution may interrupt the task before a terminal record is produced. Remote MCP OAuth additionally supports native PS through a paired, remotely connected Local Agent when the owner explicitly grants read, write and execute. Supply the actual Neon chat directory ID as chatId. Logs are synchronized when the terminal task is queried or history is requested; the browser can also recover outstanding logs from that chat's local outbox.

### Incremental Neon synchronization

Apply the current member-neon migration before deploying the Worker. The directory change journal retains the most recent 2,048 changes per directory. A missing or expired revision resets only that directory. An active browser context keeps up to 128 directory snapshots (up to 4,096 cached entries per directory) and a 32 MiB bounded content cache, discarded on logout, provider switch or authorization failure. Directory pages contain metadata, not file contents. Upload uses a SHA-256 manifest of the existing 1 MiB blocks; unchanged blocks are copied internally, and the client sends only changed blocks. A fully identical upload keeps the prior version. A transaction publishes the new version only after all required blocks arrive. Chunk status and completion receipts support retry after a lost acknowledgment. Download accepts ifHash for a cached block, and returns unchanged without a base64 payload when hashes match. Existing file viewers still request complete content when they require a File object; readRange is available for callers that only need part of a file. CLI upload computes the manifest automatically; download accepts --basis OLD_FILE (use a separate --output path) and --resume SESSION_FILE. MCP tools/list advertises the Neon-specific parameters. The cache is in memory, not a persistent offline copy; first reads, cache misses, changed block boundaries and expired directory history still require the relevant data.

OAuth tokens do not automatically authorize native PS; a valid Local Agent device registration and full existing PS permission are required. A remote PS completion is written to the same powershell-log format without mapping Neon to Windows paths. Remote PS requires read/write/execute and an explicitly selected chat ID. The production OAuth exchange and real Windows/Neon connection must be tested after deployment.

**Deployment gate:** Verify the member/Neon migration against the target database before exposing the updated Worker or member cloud UI to production traffic. A passing GitHub PostgreSQL regression does not prove the production schema is current.
