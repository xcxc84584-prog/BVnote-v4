# Deployment Defense Mechanism (DDM)

Repository-wide defense gate for one optimization target at a time.
1. Pin the trusted baseline commit; add SCI, DET, configuration and fixtures before editing product source. Run baseline-vs-baseline plus a negative control. No implementation until green.
2. Implement one target, measuring UTF-8 source bytes (1024 bytes/KB), not line count or formatting changes.
3. Run SCI and DET against the pinned baseline. Compare outputs, states, errors, side effects, and UI cascade where applicable; declare any intentional differences before implementation.
4. Run general CI, release checks and security checks. Never relax a failing detector just to pass.
5. Merge/deploy only after all gates pass; verify actual production deployment and live smoke before cleanup.
6. Remove transient SCI/DET/fixtures and workflow entry in a separate CI-verified commit; retain reports and useful general regressions.

Use CORE constants, six locales, global palette, existing UI layers, LOG, HTTP LOG and event-chain contracts. Do not log credentials or user data. DDM is tooling, not product source, and is excluded from KB accounting. GitHub requires the temporary workflow entry under .github/workflows; its logic lives here. Baselines are pinned Git objects, not copied application code. Reports are retained in Reports/ and workflow artifacts.
