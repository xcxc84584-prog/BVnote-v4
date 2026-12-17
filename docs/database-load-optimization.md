# Database load reduction
Baseline: v0.1.57. No production database credentials or telemetry were used; the numbers below are deterministic cadence comparisons, not measurements of compute-hours.

| Path | Previous | New |
| --- | --- | --- |
| Scheduled cleanup | 96 executions/day | 24/day |
| Account poll | 240/hour per open client | 120/hour |
| Account status SELECTs | up to 2/request | 1/request |
| Log upload timer | 120/hour | 30/hour |
| Performance upload timer | 60/hour | 30/hour |
| Recovery heartbeat | 2 SQL calls | 1 SQL call |
| Collapsed device panel | 720/hour | 120/hour (hidden: no periodic requests) |

Actual uploads depend on pending events; navigation and reconnect flushes remain. No cross-request authorization cache is used; each protected request still checks the live database, as do remote task dispatches and recovery heartbeats. The heartbeat query returns policy only for a valid unexpired device. User/account polling is less frequent, so passive UI revocation detection may take up to the new poll interval plus network latency; explicit protected requests are unaffected. Log uploads may be delayed by up to two minutes while visible; hidden queues flush on visibility changes and network restoration. The local journal is durable; performance queue remains bounded in RAM.

Hourly physical cleanup can leave expired records in storage longer (by up to 45 additional minutes compared with the prior schedule); authorization and feedback attachment expiry remain enforced on access. Visitor allocation also reclaims expired slots on demand. Existing session, task and receipt data are not deleted by this change.

Deploy and verify with Neon compute-hours, active duration, requests per route, rows written and p95 latency; compare equal traffic windows. An open connected recovery agent still requires frequent authorization/policy checks, so this change does not guarantee scale-to-zero under active connections. Pro storage migration is a separate project.
