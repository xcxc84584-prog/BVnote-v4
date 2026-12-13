# Second CLI/MCP performance pass (v0.1.35)
- Baseline measured through connected MCP on 2026-12-13: three sequential full README.md reads of 12632 bytes each, 3309/1937/2167 ms (7413 ms total); three concurrent 4096-byte ranges, 2198 ms total. Different request sizes; not a controlled speedup comparison.
- Direct CLI requests remove the redundant tools/list round trip; the server still performs authorization, argument validation and scope checks.
- CLI perf is read-only, max 16 requests and concurrency 4. Report payload KiB/s, request/response body bytes, successful req/s and p50/p95. Does not report physical link throughput. No uploads or model calls in benchmark.
- HTTP logs include body sizes, operation, elapsed processing time, and server timing. No file contents, credentials or paths logged by new metrics.
- Upload remains sequential with offset/checksum checks. Download remains sequential: no unsafe parallel chunk writes or changes to authorization limits.
- Test npm test; use cluster perf fs_read '<JSON>' 6 3 on authorized local CLI after deployment.
- Compare identical file/range/count serial and parallel; record warm/cold runs, errors and server processing time separately. Do not claim 128 MiB/s configured limit as measured bandwidth.
