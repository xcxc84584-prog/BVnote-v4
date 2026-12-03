# Stage 4 — recovery and release gate
## Implemented
- Cooperative stop for manual transfer modal: stop at a stream/commit or durable chunk boundary. Never cancel an in-flight remote mutation or acknowledge an unconfirmed command. Existing batch/transfer checkpoints survive. Automatic commit pauses for the current session after cancellation; manual action, preferences change or reinitialization can resume.
- Durable scan-in-progress marker on existing checkpoint store. Partial page writes remain in IndexedDB for retry but cannot be projected as a complete workspace snapshot. Next pull forces a full scan even if Drive changes says unchanged. Checkpoint advances only after full success.
- Six locales, common palette, centralized event IDs and existing HTTP/frame metrics. No schema migration or production gate change.
## Release decision: NO GO
The four implementation iterations deliver a gated candidate, not production acceptance. Drive v3 files.version is output-only and the existing metadata-then-PATCH is not atomic CAS. Current server only materializes creates; acknowledged remote updates/deletes/moves, attachment conflict resolution, whole-tree reconciliation and offline startup remain incomplete. An applying receipt after process termination cannot be blindly replayed. Keep both original and pending data. Do not activate until the provider precondition or immutable mutation protocol has verified concurrent-writer behavior.
## Staging acceptance (not executed)
1. Back up actual Drive repository and Neon receipts; inspect schema (010 consolidated migration is only needed if missing; do not repeat blindly). Use isolated staging repository and credentials, not production.
2. Two devices: simultaneous same/different entity edits; external Drive mutation between preflight/write; stale version must never overwrite.
3. Interrupt upload before first chunk, after chunk ACK, after final chunk before receipt, after Worker ACK before local commit. Verify exact operation/batch IDs and bytes after resume. Simulate Worker termination leaving applying state; preserve pending data and investigate.
4. Interrupt paginated Pull, cursor expiration, malformed JSON, duplicate name and missing folder; no false deletion or complete projection. Verify complete retry.
5. Verify local pending overlay, move/dependency conflicts, rejection of unsupported mutations, logout/context switch and no cross-account disclosure.
6. Test modal on Android/iOS/desktop in six locales and light/dark palettes; measure ms/FPS/KB/s from actual journal. Ensure no credentials or document content enter logs.
7. Rollback must preserve IndexedDB, Drive and receipts; no destructive migration. Only enable gate after all blockers and real smoke tests pass.

Additional regression: stop after a confirmed attachment chunk, reload IndexedDB, resume at provider offset without replaying prior chunk. Record actual cancellation delay in the existing cloudCancellationMs metric and expose paused state in sync details.
