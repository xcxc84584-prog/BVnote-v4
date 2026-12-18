# Pro V7 development stage 1 — not enabled for users

The existing Neon project PRO CLUSTER NOTE contains the separate cluster_pro database.
Never use DATABASE_URL for Pro. The schema migration reproduces the existing Console
initialization and the node-sync migration adds a transaction-scoped node batch API.
Do not deploy or enable the feature until the migration has passed PostgreSQL CI,
the server-only PRO_DATABASE_URL login has SET permission for pro_runtime (without
database-owner or BYPASSRLS membership), and end-to-end integration has passed.

The Worker boundary is gated by PRO_STORAGE_ENABLED=true and the existing authenticated
membership check. The browser Linker also checks current membership before opening or
calling the Plugin. This is an engineering branch, not a release.

## Implemented foundation
- Independent Plugins/Pro folder and browser/server Linker boundaries.
- IndexedDB atomically commits node metadata and outbox; account/workspace isolation.
- Background batch push, acknowledged progress, backoff, durable unsent changes.
- Request-scoped tenant RLS with database-side revision and replay receipt checks.
- Exact node fetch, paged child metadata list and deduplicated concurrent reads.
- PS context snapshot helper (not yet attached to existing PSChat).
- Node deletion tombstones, nonempty and cycle checks on the server.
- Dedicated PostgreSQL regression CI.

## Remaining before enablement
Existing repository APIs use filesystem handles and can recursively enumerate content.
The node API is not yet wired into the existing repository, chat, map, and file paths.
No Basic UI or cloud backup migration is performed. No production membership UI or
virtual root is enabled. Need full data/content transfer (objects, chunks, streaming,
attachments), cached paging with local overlays, cross-device delta invalidation,
conflict resolution UI and recovery, explicit online/visibility scheduling, real UI
progress and locale/theme integration, PSChat global history adapter, safe migration
and account expiry/export policies, live Worker credentials and tests. Current batch
sync is node-metadata only; it is not complete document or repository synchronization.

## Stage 2 — file adapter foundation
- IndexedDB holds immutable per-revision Blob data and atomically commits file metadata,
  content and outbox. A filesystem-shaped Linker adapter supports direct child listing,
  file handles, seek/truncate/abort, and directory/file operations without local folders.
- File publish stages SHA-256 checked 256 KiB chunks; a database transaction verifies
  exact chunk lengths, total bytes and file digest before publishing the content pointer.
  Replays use the operation receipt; clients only download the selected file revision.
- Provisional limit: 64 MiB per file; larger streaming files require additional design.
  Database staging retention/quota and old revision reclamation are not yet implemented.
- This adapter is not yet mounted in the existing Project UI. Recursive enumeration
  and Basic-only filesystem assumptions still need adaptation. No production migration,
  credential provisioning, user mode migration, release version or enablement in this stage.
