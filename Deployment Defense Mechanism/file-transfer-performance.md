# 第三次效能優化：文件與傳輸（v0.1.35）

## Scope
- CLI repository download and direct filesystem download use bounded parallel range requests (1–4).
- Repository manifests and entry listings use ordered four-way bounded reads. Existing per-file checks and read/write gates remain authoritative.
- Repository attachment reads return underlying file version; every download chunk must match the first version, size, offset and expected length.
- CLI download stages to a temporary sibling directory, writes in offset order, computes SHA-256, syncs and publishes by exclusive hard link. Existing files are never overwritten. On failure, staged data is removed. Requires a filesystem supporting hard links.
- CLI upload hashes the open handle, checks its metadata before/after chunks, validates offsets and uses the same session for recovery. Upload status now returns expected SHA-256. One retry only when status confirms the exact uncommitted range and original full-file hash; unknown finish outcomes are not automatically replayed.
- No protocol frame increase, no new MCP tool registration, no bypass of VU, transfer pacing, quota or confirmation. Old Local Agent attachments without version cannot use new verified repo download until runtime updated.
- Download resume across process exits is not implemented; upload resume requires live original session. Local Agent restart persistence is not added. Multi-MCP shared board remains separate.

## CLI
- `cluster repo download DEVICE ATTACHMENT_ID LOCAL_FILE '{"parallel":4}'`
- `cluster mcp fs_download '{"deviceId":"DEVICE","path":"F:/source.bin","file":"./output.bin","parallel":4}'`
- `cluster repo send DEVICE LOCAL_FILE '{"path":"REPOSITORY_PATH"}'`
- `cluster repo resume DEVICE SESSION LOCAL_FILE '{"path":"REPOSITORY_PATH"}'`

## Verification
Run `node --test test/file-transfer.test.mjs test/repository-agent.test.mjs`, full CI, Windows installer and browser regressions.
Verify existing file protection, changed-version rejection, exact bytes, loss of chunk ACK, bounded parallelism and temp cleanup. After deploying and updating Local Agent, compare same binary and encoding with parallel 1 and 4, record payload KiB/s, elapsed time, p95 and errors. Test 1 MiB, 64 MiB, 1 GiB within configured quota. These are test targets, not measured results.
