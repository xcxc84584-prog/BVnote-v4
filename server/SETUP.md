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
