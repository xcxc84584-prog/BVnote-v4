# v0.0.76 — OP-01–OP-10 integration

Baseline: 8c3d4e0a07f63ea32ea84b570ef8137c712faaf7 (v0.0.75).

| Pass | PR | Change |
|---|---|---|
| 01 | #81 | Shared signed user-session manager |
| 02 | #82 | IndexedDB v2 pending journal index and durable acknowledgements |
| 03 | #83 | Text row and stable block reuse |
| 04 | #84 | Agent mounted-view updates |
| 05 | #85 | Shared two-tier resource pool |
| 06 | #86 | Linear eviction ranking and single-victim path |
| 07 | #87 | Fixed priority buckets |
| 08 | #88 | Remove obsolete local state and helpers |
| 09 | #89 | Eight internal immutable configuration domains |
| 10 | Integration | Release tags, configuration regression assertions and deployment checklist |

## Deployment
Deploy the tested main revision with npm install --prefix server, then run npx wrangler deploy from server. GitHub Pages publishes from its configured source. No new Neon SQL migration in these ten passes. Verify /health and frontend version independently; perform login, Drive, journal and large-document smoke tests on real devices. Do not infer real-world FPS gains from algorithmic complexity or CI.

## Rollback
Cloudflare Worker may be rolled back independently if needed. For frontend rollback retain the IndexedDB v2-compatible journal reader; do not delete user databases or downgrade the schema to v1. Revert individual changes or use a forward repair release after migration. Preserve account isolation, consent and server-side credential verification.
