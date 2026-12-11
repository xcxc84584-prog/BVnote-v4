# Developer access rollout

Deploy database migration `server/migrations/20261211-developer-access.sql` before the worker and frontend. The migration is idempotent and preserves existing membership, blacklist, data and audit entries. All existing accounts are non-developers until explicitly granted in the administrator account list. No automatic promotion.

The AI key verification and response endpoints check the live account entitlement; the browser checks on entry, turn and tool calls. Already issued local or provider operations cannot necessarily be undone. Revocation disables subsequent feature use. The API key remains in the existing local vault; unrelated MCP, PowerShell and membership features remain independent.

Regression: npm test; PostgreSQL migration and developer-access-regression.sql in CI.