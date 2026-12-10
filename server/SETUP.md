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

## Account administration
Before deploying this revision apply `server/migrations/20261210-account-lists.sql` to the existing database. The migration preserves existing logs and initializes old account registration estimates from the earliest retained log. Unknown dates stay unknown; new accounts receive the database clock. No cloud storage or OAuth migration is included. Blacklist checks deny authenticated service requests and fresh Google sign-ins; local/offline files remain under device control.

## Member-only Neon repository backups
Apply `server/migrations/20261210-neon-backup.sql` after the account-list migration, before releasing the Worker. This is an independent owner-scoped snapshot store, not the legacy Drive or MCP storage. The active revision is only switched after validating paths, parent directories and all SHA-256 chunks; interrupted uploads leave the active revision intact. Expired staging sessions are discarded by scheduled cleanup or the next upload. New login and remembered-session restore require online account validation; while open, account status is polled every 15 seconds, with an unverified-account screen after 60 seconds without successful validation. Limits are defined in CORE.storage.backup. Downloads replace differences only; local rollback staging is retained if recovery fails. Do not delete `.cluster-note-sync-*` recovery directories until the local repository is verified. A recovery.json marker is written before local mutations, recording the paths to remove, upsert, and restore from original/. If a browser or device terminates during publication, another sync is refused until the operator verifies/restores those paths and removes the recovery directory. Files outside repositories/ are never part of the snapshot.

### Backup transfer v0.1.25
The existing Neon tables/functions and 96 KiB chunks remain compatible; no new migration is needed. The Worker supports bounded homogeneous batches through one SQL transaction. Upload retry uses an owner/root-bound `.cluster-note-sync-upload.json` checkpoint and the existing staging lease (one hour since last successful operation); if the lease expired, the same session is rebuilt and only available chunks reused. Download stores SHA-256-verified chunks in a revision-specific `.cluster-note-sync-download-<uuid>` directory; failed attempts reuse these chunks. Explicit cancel tries to abort the upload and clears download cache; a server-unreachable abort is resolved by lease expiry or a later retry. Recovery marker rules remain unchanged. Progress is phase-specific; byte rate is acknowledged useful payload, not HTTP wire rate.

The new client falls back to individual requests if an older Worker rejects the batch operation; the individual hash query limit remains 128 for rollout compatibility. Independently triggered CI must pass on the final release commit before merge.

### v0.1.26 synchronization modes
The UI requires an explicit mode before starting. Difference mirrors the source; incremental updates only source paths and preserves all destination-only files, rejecting file/directory and normalized name collisions. Upload checkpoint includes the selected mode so a prior staged deletion cannot leak into an incremental job. Adaptive batches are bounded and reduce concurrency on retry or slow responses. Background UI detaches from the modal but retains the structural lock and account validation. Hidden browser tabs may run; OS/browser suspension can pause execution. References: https://github.com/rclone/rclone/blob/master/docs/content/commands/rclone_sync.md and https://github.com/GoogleChromeLabs/page-lifecycle .

Validation uses a bounded pool of dedicated hash workers for larger files, batched reads with unchanged SHA-256 chunk boundaries, and full verification before publication. It deliberately does not trust persistent size/mtime-only fingerprints. Agent request interruption can pause the current in-memory model round and resume it explicitly, without automatically replaying previous tool results; no API key or conversation checkpoint is persisted by this feature. Browser freeze/discard can still suspend or terminate in-memory Agent work. Continuing a lost model request may incur an additional provider charge.

The default-checked background control governs whether the transfer dialog can be minimized; the browser may still suspend an inactive tab regardless of this setting. Repository mutations stay locked until transfer and index refresh finish. The final release commit includes independently triggered CI rather than relying solely on the automatic release commit.
