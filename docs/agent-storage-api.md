# Agent Storage CLI / API v1

CLI and HTTP share the same Worker authorization and implementation. Existing Google Drive OAuth binding is required. This is a bounded first release, not MCP or a background agent. Apply server/migrations/agent-grants.sql before deploying the Worker.

## Authorization

A signed-in owner obtains a short-lived scoped capability using POST /user/agent/grant with an existing user or Drive session Bearer token. Body: {"scope":"root","permissions":["read"]}. Optional permissions are write and trash (explicit opt-in, read required). The response contains a 15-minute token. Never hand an AI the user token or Google refresh token. Put only the scoped token in CN_AGENT_TOKEN. Scope and bound folder ID are signed, and the binding is checked per request. Grants are persisted and checked on each request. Disconnect or reauthorization invalidates existing grants; owners can list or revoke them in the storage UI. In-flight requests may finish.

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

## Large transfers and ALLOWALL

Use the signed-in storage management panel > Agent access grant to issue a token after user consent. The CLI owner commands require CN_USER_TOKEN plus interactive confirmation (not an Agent token). Never supply the owner credential to an automated agent. POST /user/agent/approval with {scope,confirm:true} issues a 120-second single-use approval; POST /user/agent/allowall with {scope,approval} consumes it atomically. Both require an authenticated owner, not an Agent token. This is an owner-authorized API assertion, not cryptographic proof of a human gesture. Agent tokens cannot mint additional grants.

ALLOWALL includes read/write/trash, skips individual file-trash confirmation, and raises the application transfer cap from 1 GiB to 5 GiB for 15 minutes. Root/other-account isolation, folder-trash prohibition, authentication, quotas and per-chunk caps remain. These are application limits, not guaranteed throughput or available Google storage. Existing 128 KiB small-file endpoints remain available.

- download_chunk: {id,offset,length,version?}; version is required after offset zero. Returns base64 data, nextOffset, total, version, done. Checks metadata version after each range request.
- upload_start: {name,parentId?,total}; creates Google resumable session and returns encrypted owner-bound session ticket (keep private).
- upload_status: {session}; asks Google for committed offset.
- upload_chunk: {session,offset,content}; accepts base64 chunks up to 1 MiB; 256 KiB alignment except final chunk.

CLI example: node cli/agent-storage.mjs upload '{"name":"large.pdf"}' --input large.pdf --resume upload-session.json
CLI example: node cli/agent-storage.mjs download '{"id":"FILE_ID"}' --output large.pdf
CLI example: node cli/agent-storage.mjs allowall '{"scope":"root"}'

Persisted upload tickets expire after 24h, but each request also requires a valid 15-minute Agent grant for the same binding. Renew the grant with owner approval as needed. An ambiguous completed upload may require manual listing rather than automatic recreation. Download supports --resume download-session.json, checks the saved SHA-256 prefix and version, truncates uncommitted bytes, and returns a final local SHA-256. No large-file overwrite yet. No permanent deletion, no folder-trash, single-token and scope-wide revocation supported. Keep local resume files private and use trusted CLI processes. Metadata checks do not eliminate concurrent external Drive move races. Base64 adds about one-third overhead. Logs contain timing, bytes, status and trace but no file contents or credentials. Headless calls do not produce FPS.

Design references: https://github.com/googleapis/google-api-nodejs-client ; https://github.com/tus/tus-js-client ; https://github.com/googleapis/gcs-resumable-upload ; https://developers.google.com/workspace/drive/api/guides/manage-uploads . This is an original implementation using native Drive resumable requests, not a tus-compatible server.

## Grant management

POST /user/agent/grants {scope} and POST /user/agent/revoke {scope,id} or {scope,all:true}, authenticated as owner. CLI commands grants and revoke use CN_USER_TOKEN. Apply the migration first. The 20-grant cap is best-effort under concurrent issuance; database-backed revocation applies to subsequent requests. Correlation IDs persist across resumed CLI transfers and appear in Worker transfer logs; these logs are not yet persisted as user-visible database event chains. Local download SHA-256 protects checkpoint integrity, not independent remote authenticity.

## Central authorization management

Use Agent > Authorization management for grant issuance and revocation. Grant and approval requests accept durationMinutes (integer 1–525600, defaults to 15) or null (until revoked). ALLOWALL consumes a ticket bound to exactly the requested duration. Persistent grants still require a live database grant record on each request. Apply server/migrations/agent-grant-duration.sql after agent-grants.sql. Existing finite grants remain finite. Revoke persistent grants after use.
