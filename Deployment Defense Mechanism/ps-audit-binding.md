# PS audit binding and execution readiness — v0.1.35

## Observed failure
MCP command reached Local Agent and created a task, then failed with ENOENT, no exit code, no bytes and logState failed. The bound repository ID was absent from the authorized root listing and neither ordinary nor study path could be stat'ed. An explicit existing working directory did not fix execution. The source requires a durable chat audit before spawning PowerShell, so missing audit binding is the leading diagnosis, not proof of a missing executable.

## Repair
- Validate exact repository owner, marker, manifest chain and prospective audit path before launching; never guess another chat. Browser verifies the persisted selection during policy sync and clears only a confirmed missing/invalid binding; offer quick match even if no prior selection.
- Generic MCP (no explicit chatRepoId) with existing read/write/execute permission may use durable local audit only for a missing/unmatched repository. Require successful atomic local write before launch. Explicit chat operations still fail closed when the requested chat cannot record. Permission denial, scope expiry and owner mismatch never trigger fallback.
- Protected local ctl-ps-audit.json retains masked command, identity, timing, state and output byte metadata, not captured output. It is bounded by existing metadata storage limit; corrupt/full storage blocks new tasks. No automatic deletion, cross-chat migration or command replay. Local audit destination is reported explicitly; records are not inserted into a replacement chat.
- Detect the Windows PowerShell executable, probe trusted PowerShell 7 installation as startup fallback, use installed-agent directory as default working directory; explicit cwd continues existing authorization. Cache bounded engine readiness check; never rerun a command after spawn.
- Distinguish authorization, engine readiness, repository matching and audit readiness in ps_status. Preserve bounded native error codes (ENOENT, EACCES, EPERM) instead of returning operation_failed. Task view indicates audit/cwd/spawn failure stage.
- Preserve Profile 2 transfer capacities, current permissions, required confirmation, actor ownership and scheduling limits. No SQL migration.

## Verification
Run node --test test/ps-task-contract.test.mjs test/repository-agent.test.mjs test/remote-agent-client.test.mjs and full CI/browser/Windows tests. Exercise audit store failure, exact repository preflight, fallback start/finish and engine unavailable. After Worker and Local Agent update, test generic PS while unpaired, then explicitly rematch and verify repository log creation, output, status and named sessions. No production command execution or deployment claimed by this source change.

Installer source bundle budget: 256 KiB → 272 KiB (+16 KiB), retains enforced capacity and embedded runtime hash verification. First CI reported 267391 raw source bytes; actual final bundle rechecked by CI. Named sessions preserve their own working directory after startup. Failure stage and audit destination are retained in task checkpoints.
