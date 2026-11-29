# Factory design

Factory v1 installs generic workflow guidance and validates evidence attestations. It does not execute the workflow. Use the [runbook](../runbook.md) for commands.

## Contents

- [Components](#components)
- [Installed files](#installed-files)
- [Ownership and recovery](#ownership-and-recovery)
- [Evidence and verdicts](#evidence-and-verdicts)
- [Safety limits](#safety-limits)
- [Remaining phases](#remaining-phases)

## Components

- [src/factory.ts](../../src/factory.ts) parses command-specific flags and selects operations.
- [src/factory-plan.ts](../../src/factory-plan.ts) loads adoption configuration, observes package scripts and stack markers, and builds a deterministic file plan. Discovery is shallow and executes no target commands.
- [src/factory-install.ts](../../src/factory-install.ts) stages files, publishes create-only hard links, records ownership, detects drift, and handles rollback.
- [src/factory-schema.ts](../../src/factory-schema.ts) validates versioned documents.
- [src/factory-evidence.ts](../../src/factory-evidence.ts) checks task dependencies, ownership, commit identities, required check results, and review attestations.

## Installed files

The bundle installs `.slopgate/guidance.md`, `capabilities.json`, `adoption.json`, and adoption/task/evidence schemas under `.slopgate/`. A selected tracker adds `.slopgate/issue-tracker.md`.

Selected agent adapters go to these paths:

- Claude: `.claude/rules/slopgate-factory.md`.
- Codex: `.agents/slopgate-factory.md`. The team must approve a reference from its `AGENTS.md`; the installer does not edit it.
- Copilot: `.github/instructions/slopgate-factory.instructions.md`.

Adapters are instructions, not authenticated integrations. Factory installation does not install legacy skills, change workflows, or enable branch protection.

## Ownership and recovery

`plan` prints observations, source-pin attestation, configuration hash, path checksums, and file states to stdout. It writes nothing to the target. Shell redirection of stdout is a separate write. Existing unowned files conflict even when their contents match.

`init` compares the current plan with the reviewed plan. It requires `--approve`, refuses conflicts, and has no force mode. It stages files under `.slopgate/`, creates a transaction journal, and publishes files through exclusive hard links. `.slopgate/manifest.json` records owned file checksums.

Replan before rerunning installation. With unchanged owned files, the rerun performs no file changes. An old pre-install plan is stale. Changing an installed bundle requires rollback before replanning; v1 does not upgrade files in place.

`doctor` compares owned files with the manifest and reports a retained transaction. It is not a health check for commands, agents, credentials, or CI.

Ordinary rollback checks all owned files before deletion. Drift aborts the operation before ordinary deletion begins. Recovery after an interrupted install also checks staged hard-link identity. It does not delete a conflicting replacement merely because its bytes match. Empty directories and unowned files remain.

## Evidence and verdicts

A task document identifies the master issue, task, tagged owner, dependencies, claim, isolated workspace, and candidate SHA. The graph must be acyclic. The selected task must be claimed by its owner, and its dependencies must be complete. These are document checks, not remote locks.

Evidence binds the task and owner to the expected 40-character commit SHA and adoption configuration hash. Required checks must pass at that SHA. Missing, failed, stale, skipped, or N/A required checks cause NO-GO. Review must attest human approval at the same SHA. The duplicate-PR check must attest that existing work is clear.

The validator does not run commands, read artifacts, authenticate reviews, verify the installed source pin, or fetch GitHub/Linear state. Independently verify those facts. `--sha` is a caller-supplied expected commit, not a remote lookup.

Report-only mode returns exit 0 for GO and NO-GO. Explicitly selected enforce mode returns exit 1 for NO-GO. Invocation and validation errors exit 2. A GO always requires a human decision and never permits merging, deployment, publishing, or other external writes.

Benchmark fields accept null for unmeasured values. Do not treat null as zero or claim performance gains without measured evidence.

## Safety limits

- Require exclusive, quiescent filesystem access during installation and rollback. The filesystem must support hard links within the target filesystem.
- Symlink parents are rejected. This is not protection against a hostile concurrent writer or an operating-system sandbox.
- Staging and the journal support exception and interruption recovery. They do not promise power-loss durability or an atomic whole-directory swap.
- Configured command arguments and approval fields describe a reviewed policy. They do not grant permission to execute commands or make external writes.
- Preserve edits and resolve drift manually. Never remove conflicting files to make rollback pass.

## Remaining phases

Executable command orchestration, resource-enforced sandboxes, authenticated provenance and artifacts, tracker-backed exclusive claims, cache and subprocess limits, safe upgrades, and measured adoption pilots remain separate work.

No release, package publication, template conversion, infrastructure deployment, or production factory operation is established by this bootstrap. See the [bootstrap boundaries](../../factory/BOOTSTRAP.md) and [operating contract](../../factory/guidance.md).
