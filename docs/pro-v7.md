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

## Stage 3 — agent isolation foundation (disabled)
- Browser API-key agent sessions are bound to a directory and a live authorization
  callback; list/read/replace use the existing Pro Linker. Replacement uses the
  atomic IndexedDB transaction and rechecks scope ancestry and expected revision.
  The application must supply its existing policy callback and active scope; no
  automatic permission is granted merely because a user has an API key.
- External MCP has a separate bearer-token endpoint /mcp/pro and a member-only
  explicit read-grant API /user/pro-storage/agent-grant. Grants refer to a published
  directory, are revocable, expire within 24 hours, and cannot use Basic/Drive
  grants. Only metadata pages and requested published chunks are exposed; no
  direct agent write route. Existing MCP OAuth and Basic endpoints are unchanged.
- Keep PRO_AGENT_ENABLED false until the UI grant flow, standard MCP OAuth
  integration, API-key runtime scope wiring and mode selection integration, PSChat
  location integration, and live end-to-end acceptance are complete. Remote
  writes must be browser-mediated with the existing grants, approval and
  IndexedDB outbox; never publish directly to Neon from an agent.
- Apply 20261218-pro-agent-read.sql only to cluster_pro after regression passes.

- The existing API-key runtime now optionally advertises Pro list/read/replace tools only when the Project supplies a scoped capability; it retains the existing developer authorization, file-action budgets, and confirmation. No production UI supplies this capability yet.

## Stage 4 — Project pilot integration
- Basic | Pro controls use the six existing locale choices and global CSS palette.
  Pro uses its own account-bound virtual root and stores only the descriptor and
  device ID in browser settings; no physical directory picker or Basic TSAC session.
  The previous Basic descriptor is retained independently when switching modes.
- Project manifest and storage-json writes now use the Pro adapter. The existing
  API-key chat runtime can read only current-chat authorized attachment IDs; all
  managed attachment mutations continue through existing confirmed chat tools.
- Direct entry lookup avoids enumeration for a selected file; visible metadata
  refreshes on demand after a short cache lifetime/reconnect. Verified download
  chunks persist through browser restart; multi-chunk upload retries query staged
  part receipts instead of retransmitting acknowledged parts.
- Browser-dispatched PowerShell execution stores a Pro display-location snapshot
  separately from the actual command working directory; the existing local global
  audit remains authoritative. Finished Pro logs read from local audit pages are
  queued durably in IndexedDB and uploaded independently; a disconnected local
  audit can show its published Pro archive. Basic audit rows are not copied.
- Pilot remains gated by PRO_STORAGE_ENABLED. Before enabling: validate real
  Chat/Map/table and placement navigation with an authenticated Pro Worker,
  ensure directory projection does not recursively download unrelated manifests,
  add conflict-resolution UI, independent remote MCP OAuth and browser-mediated
  CRUD, PS archive merged cross-device paging/deletion and automatic capture
  outside the log viewer, staging/cache retention limits, and production secrets.
  No schema migration or credentials applied to production at this stage.
