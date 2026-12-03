# Cluster Note 0.0.80

- Advance frontend, admin, legal and module cache keys together to 0080.
- GET /version is a no-store, database-independent release check.
- GET /health includes the release and Cloudflare runtime version ID and build time.
- Agent verification checks release compatibility before sending an API key; failures display frontend/backend release, runtime version ID and sanitized transport cause.
- Narrow-screen Agent dialog uses the existing palette and layout variables.
- No SQL migration; Pages and Worker deployments must both finish. Actual OpenAI credentials are not part of automated tests.
