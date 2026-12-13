# Fourth capacity pass — v0.1.35

Previous PR head 4e824adc passed CI, workspace browser and PowerShell installer syntax. This change doubles capacity limits for the third-pass transfer pipeline, not a throughput claim.

| Parameter | Previous | New |
|---|---:|---:|
| Download / repository / filesystem / CTL read concurrency | 4 | 8 |
| CLI benchmark calls | 16 | 32 |
| Remote pending tasks | 16 | 32 |
| Remote frame bytes | 65536 | 131072 |
| FS read bytes | 32768 | 65536 |
| Repository attachment bytes | 24576 | 49152 |
| CTL call count | 64 | 128 |
| CTL device scan page | 16 | 32 |
| ACI tasks / page | 96 / 20 | 192 / 40 |
| ACI prompt / result chars | 6000 / 8000 | 12000 / 16000 |
| ACI normal / active poll ms | 3000 / 500 | 1500 / 250 |
| Initial retry base ms | 750 | 375 |

Capacity profile 2 is advertised by updated Local Agent in the authenticated connection URL; server forwards it internally and uses legacy capacity when absent. New CLI queries device status once for download range sizing. Unspecified read lengths retain legacy values for API compatibility. Upgrade Worker first, then Local Agent and CLI. A new client connecting to an old Worker is not guaranteed to support expanded transfer.

Retain grant checks, path authorization, exclusive writes, SHA-256 and version checks, upload sequential offsets, API Key autonomy, existing account transfer rate/quota and cloud provider constraints. Idle ACI poll remains 6000 ms to avoid unnecessary requests. DO record limit stays 110000 bytes; read board keys in batches of 96. Multi-grant shared board is not part of this work. Existing 128 MiB/s rate ceiling requires separate coordinated database migration, not changed. No account permissions or grants are modified.

Tests: profile negotiation advertisement, frame size bounds, eight-way ordered download, read-only 32-call benchmark, exclusive writes, CTL capacity, ACI queue capacity. Run full CI and update Local Agent for deployed test. Compare same binary and encoding at 1/4/8 workers; check memory, frame sizes, P95, KiB/s and failures; test uploads, downloads and low-memory devices. Do not claim throughput is doubled or quadrupled without actual measurements.
