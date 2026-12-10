# Repository backup recovery

The incident log showed 445 successful backup HTTP requests and repeated local-stage failures. Root exception was not retained. This change keeps verified stage files keyed to local manifest fingerprint, remote revision and update policy. Temporary file names are SHA-256 of relative paths; recovery markers use schema 2 and layout sha256-path. Original files are still backed up before publication and restored on caught publication errors. On explicit cancellation temporary stage data is removed. Unknown errors are not blindly retried. No SQL migration is required for diagnostic event strings. No raw paths, exception messages or credentials are transmitted; file IDs are truncated path digests. Actual USB free-space availability cannot be queried reliably through File System Access API; QuotaExceededError is classified and exposed. Validate on the affected Windows USB device before release.

## Verification

Release generation and 762-test suite: 756 passed, 6 skipped, 0 failed. Release lint and Worker dry-run passed. Regression includes 331 stage items, failure at item 129, and reuse of the first 128 verified files. Run the independent PR checks against the generated release assets before merging.
