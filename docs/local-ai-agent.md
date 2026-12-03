# Local AI Agent — ChatGPT 6 API-KEY-MCP

## Web configuration

Repository header → AI Agent configuration → ChatGPT 6 API-KEY-MCP → enter key → Verify.
The selected profile uses the documented `gpt-6-luna` model. Default verification is a model metadata lookup, not a billed inference test. A restricted key with Responses write access but without Models read access can instead explicitly opt into the small Responses probe (may incur a charge); the probe sends only a fixed prompt, no repository data. A successful metadata lookup alone does not prove inference quota or Responses write permissions. Errors show sanitized origin, HTTP status, known provider code and model without exposing the key or raw provider message. The authenticated Worker forwards the submitted key only to the fixed OpenAI models endpoint. After verification, the key is stored in an account-scoped IndexedDB vault encrypted with a nonextractable Web Crypto key. Reload or reopening restores it for the same signed-in account. Logout, disconnect, replacement and upstream key rejection clear the vault. This is not protection against malicious same-origin JavaScript or a compromised device; use only trusted devices. The key is not logged. Subsequent requests forward the key and the current turn to the fixed OpenAI Responses endpoint. The local read test checks the currently bound local root and its owner without sending file contents to the Worker. A cloud-only root is not a local filesystem.

The browser key is **not** a local CLI credential. Supply the local CLI's key independently using an environment variable/secret manager. Do not enter keys in shell command arguments, repo files or logs. This feature does not install a remote tunnel or expose the browser filesystem to the internet.

## Local command-line client (Node.js 22)

Run from a checkout of this repository on the computer containing the Cluster Note local storage. Set ROOT to the absolute path of the selected local storage folder (not the source checkout). OWNER must match the owner in that folder's .cluster-note.json. The owner is a consistency check; OS permissions and explicit root selection are the actual authorization boundary.

PowerShell examples:

```powershell
$root = "D:\ClusterNote"
$owner = (Get-Content -Raw (Join-Path $root ".cluster-note.json") | ConvertFrom-Json).owner
node tools/local-agent.mjs --root $root --owner $owner api list_repositories '{"path":""}'
node tools/local-agent.mjs --root $root --owner $owner mcp
```

The MCP command is a newline-delimited JSON-RPC stdio process, not a public URL; configure your MCP client to spawn node with those arguments. Supported tools: list_repositories, list_entries, search_entries, read_entry, read_attachment. Use repository IDs joined with '/' for nested paths. Lists return next offsets. read_attachment supports utf8/base64 and bounded ranges; binary PDF/image extraction is not implemented. No create/write/delete/shell tool.

For a loopback-only HTTP API, set CLUSTER_NOTE_LOCAL_TOKEN to a random secret of at least 32 URL-safe characters, then run:

```powershell
node tools/local-agent.mjs --root $root --owner $owner serve 8765
```

POST http://127.0.0.1:8765/v1/read with Authorization: Bearer <local-token>, JSON body {"operation":"list_repositories","arguments":{"path":""}}. Browser origins are rejected. The token is distinct from the OpenAI key. Do not publish/forward this port.

For model-based use, set OPENAI_API_KEY securely in the local process environment and invoke:

```powershell
node tools/local-agent.mjs --root $root --owner $owner ask "Summarize my notes"
```

The ask command uses Responses API function calling over the same read-only API (not a remote MCP transport). Selected data and prompts are sent to OpenAI; API usage may be billed. MCP clients can use stdio or authenticated loopback POST /mcp (stateless JSON responses; no GET/SSE stream, public endpoint, or remote tunnel). Repository content is treated as untrusted input. Keep the root limited to the intended notes. The Node adapter rejects symlink/junction traversal on checked paths, but should not run against a tree concurrently modified by an adversarial local OS user. Pagination is not a snapshot of concurrently changing files.

## Deployment

Frontend and Worker update required; no SQL schema migration. Model access is determined by the supplied API project/key. Browser chat Agent management redirects to configuration unless the key is verified. Enable responses per opened chat session (off by default). On send, save the user's message first, run a scoped tool loop, then save a normal text entry prefixed [Agent]. Stop, disabling responses, changing rooms and clearing credentials cancel pending turns; already committed writes are not rolled back. The current chat tools search message text and attachment names, page message metadata, read text, and read bounded UTF-8 attachments (up to 64 KiB total file size; no PDF/image parsing). No entire-repository upload. Selected snippets and prompts are sent to OpenAI via Worker; fees may apply. The browser's MCP dispatcher is in-process, not a remote network service. The browser vault does not share credentials with CLI/MCP.
