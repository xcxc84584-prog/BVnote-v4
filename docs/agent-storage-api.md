# Agent Storage CLI / API v1

CLI and HTTP share the same Worker authorization and implementation. Existing Google Drive OAuth binding is required. This is a bounded first release, not MCP or a background agent. No database migration.

## Authorization

A signed-in owner obtains a short-lived scoped capability using POST /user/agent/grant with an existing user or Drive session Bearer token. Body: {"scope":"root","permissions":["read"]}. Optional permissions are write and trash (explicit opt-in, read required). The response contains a 15-minute token. Never hand an AI the user token or Google refresh token. Put only the scoped token in CN_AGENT_TOKEN. Scope and bound folder ID are signed, and the binding is checked per request. Disconnecting invalidates requests while the binding is absent; re-binding to the same folder does not revoke an unexpired capability. No per-token revocation in v1. Rotate/session expiry as appropriate. There is no token-issuance UI yet.

## API

POST /agent/v1/storage/{operation}, Authorization: Bearer <scoped token>, Content-Type: application/json. JSON responses include ok and trace. Operations:

- status {}: bound scope, folder, permissions, limits.
- list {"parentId":"optional folder ID","pageSize":50,"pageToken":"optional"}.
- metadata {"id":"file ID"}.
- read {"id":"file ID"}: base64 content.
- create {"name":"note.txt","content":"SGVsbG8=","parentId":"optional"}.
- write {"id":"file ID","content":"SGVsbG8="}: replace bytes; no revision precondition.
- mkdir {"name":"subfolder","parentId":"optional"}.
- trash {"id":"file ID","confirm":true}: files only, soft trash; no permanent deletion.

Parent defaults to bound root. Folder ancestry checked; root cannot be overwritten/trashed, shortcuts and Google-native Docs not supported. File cap 128 KiB, pagination max 100, ancestry depth 32. A concurrent external move can race the ancestry check; do not treat Drive as a transactional filesystem. No automated retries for writes or creates. HTTP logs record trace, status, duration, bytes, provider calls, never file content or tokens. No FPS for headless CLI.

## CLI

Node 22+; from repository root. Set environment variables securely, do not paste tokens into shell history.

```powershell
node cli/agent-storage.mjs grant '{"scope":"root","permissions":["read"]}'
node cli/agent-storage.mjs status
node cli/agent-storage.mjs list
node cli/agent-storage.mjs read '{"id":"FILE_ID"}' --output note.txt
node cli/agent-storage.mjs create '{"name":"note.txt"}' --input note.txt
```

Grant requires CN_USER_TOKEN; operations require CN_AGENT_TOKEN. CLI JSON on stdout, diagnostics on stderr, nonzero on failure. Output file refuses overwrite. Creating/writing requires write permission; trash requires trash permission and confirmation. Deploy Worker before testing, no new Google scope.
