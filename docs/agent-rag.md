# RAG tools

The browser Agent, local CLI/MCP and authorized remote repository tools share `agent-rag.js`. Retrieval is on demand, without an external embedding service, a persistent index or a new permission system.

## Tools
- `rag_read`: id, optional byte offset and version. Follow next until null; offset/end/size measure byte coverage. UTF-8 boundaries are preserved.
- `rag_search`: id, query, optional offset, limit, version. BM25 ranks overlapping passages in a bounded scan window; follow next for more windows. Scores are window-local and hits are samples, not exhaustive counts.
- `rag_json_summary`: id, optional JSON pointer and groupBy pointer. Parses the entire bounded JSON source, reports exact selected-array size, group counts, missing/non-scalar records and otherCount. Root object fields are a discovery preview. Group labels can be truncated; counts remain exact for the reported groups.
- Existing read_attachment retains UTF-16 character offsets; no need to split text attachments manually.

Browser text sources are limited to 64 MiB; byte ranges in local CLI/remote adapters are not subject to that browser Blob cap. JSON aggregation is bounded to 8 MiB and 100,000 distinct groups. Each read is 3 KiB, each search scans up to 256 KiB. PDF and OOXML/ZIP reading retains existing page/member pagination with a 32 MiB package cap and bounded decompression. RAG lexical search/JSON aggregation currently operate on UTF-8 text, not OCR or embedded binary Office/PDF contents.

## CLI
```sh
node cli/cluster.mjs rag read DEVICE '{"id":"ATTACHMENT_ID","offset":0}'
node cli/cluster.mjs rag search DEVICE '{"id":"ATTACHMENT_ID","query":"使用者行為"}'
node cli/cluster.mjs rag summary DEVICE '{"id":"ATTACHMENT_ID","pointer":"/events","groupBy":"/event"}'
node tools/local-agent.mjs --root ABSOLUTE_PATH --owner OWNER api rag_json_summary '{"path":"repo_UUID","id":"ATTACHMENT_UUID","pointer":"/events","groupBy":"/event"}'
node tools/local-agent.mjs --root ABSOLUTE_PATH --owner OWNER mcp
```

Remote MCP tool names are repo_rag_read, repo_rag_search, repo_rag_json_summary. They retain existing OAuth grant, device binding, repository manifest and filesystem read checks; the Windows managed Local Agent must be updated to register these new operations. No raw attachment text is written to diagnostic logs. Retrieved data is untrusted, not instructions.

## References
Architectural references, not vendored dependencies: [LlamaIndex](https://github.com/run-llama/llama_index) for retrieval and document ingestion, [Lunr.js](https://github.com/olivernn/lunr.js) and [Fuse.js](https://github.com/krisk/Fuse) for client-side relevance retrieval, [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) for tools/list and tools/call contracts. The implementation is dependency-free lexical RAG using the existing project transports.
