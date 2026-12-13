# Developer access rollout

Deploy database migration `server/migrations/20261211-developer-access.sql` before the worker and frontend. The migration is idempotent and preserves existing membership, blacklist, data and audit entries. All existing accounts are non-developers until explicitly granted in the administrator account list. No automatic promotion.

The AI key verification and response endpoints check the live account entitlement; the browser checks on entry, turn and tool calls. Already issued local or provider operations cannot necessarily be undone. Revocation disables subsequent feature use. The API key remains in the existing local vault; unrelated MCP, PowerShell and membership features remain independent.

Regression: npm test; PostgreSQL migration and developer-access-regression.sql in CI.
## Public release

MAP, API Key Agent and ACI are public account features. Existing developer roles and audit records are retained for future previews; membership-only backup remains membership-only. Apply `server/migrations/20261213-public-map.sql` after the existing study backup migration, before releasing Worker and frontend. This replaces only the MAP backup procedure's developer check. Account blacklist, grant/lease, key verification and tool permissions remain in effect.
