# Start with a pinned checkout

Read this file from the exact approved Slopgate commit, plus capabilities.json and guidance.md. Keep the MIT license and all copied skill licenses. Never import private memory, private company guidance, customer data, credentials or a private vault into this repository. A private setup may consume a pinned generic release, not export into it.

## Adoption

1. Inspect the target repository and its documented test/build commands without running fetched scripts. Review package scripts, lockfiles, stack, component paths, owners, existing CI and open PRs. Reuse existing work. Discovery is deliberately shallow; an agent must verify component commands, not infer them from lockfile presence.
2. Copy examples/factory/adoption.json to a local factory.adoption.json. It is an invented fixture, not a team's configuration. Replace the pin, stack, component owners and command argv. Keep report-only mode, approval gates and autoMerge=false. Verify the source pin against the approved installed checkout/package; the CLI records the supplied pin but does not authenticate provenance.
3. With Bun available, run `bun /approved/slopgate/bin/slopgate.ts factory plan --root /target --config /target/factory.adoption.json > /review/adoption-plan.json`. stdout contains a dry-run plan, observed scripts, config hash and path checksums. It performs no target writes and executes no commands. Review it before continuing. Paths containing conflicts are not installable.
4. After explicit local-install approval, run `bun /approved/slopgate/bin/slopgate.ts factory init --root /target --config /target/factory.adoption.json --plan /review/adoption-plan.json --approve`. No force mode exists. Replan before a rerun; the rerun changes no owned files. An old pre-install plan is intentionally stale.
5. Run `factory doctor --root /target`. Load .slopgate/guidance.md. Codex requires the team's approved AGENTS.md to reference .agents/slopgate-factory.md; this installer never edits an existing AGENTS.md. Claude and Copilot get scoped adapter files. Tracker adapters are instructions only, not remote integrations.
6. Keep the legacy `slopgate init` opt-in for the existing rules/skills/config/CI kit. This factory slice does not duplicate or silently install that kit, mutate workflows or enable branch protection. Preview/release skills remain the existing evidence contract.

## One accepted task

Follow spec, master/subissues and dependency DAG, single-owner claim, isolated branch/sandbox, actual tests, review and evidence at the exact SHA, then human decision. Use examples/factory/task.json and evidence.json as fixtures only. Fill configSha256 from the reviewed adoption plan. Run `factory check --root /target --task /review/task.json --evidence /review/evidence.json --sha <independently-verified-head>`. Required skipped/N/A checks produce NO-GO. Report-only deliberately returns 0 even on NO-GO; only explicitly approved enforce mode returns 1. A GO never authorizes a merge or deployment.

## Rollback and boundaries

Use `factory rollback --root /target --approve` with exclusive, quiescent access. Only checksum-matching owned files are deleted. Drift aborts before ordinary rollback deletes anything. An interrupted install retains its journal and stage; approved rollback removes only matching staged hard links. Doctor surfaces interruption. No overwrite, upgrades or automatic adoption of even identical unowned files. Preserve edited files and resolve conflicts manually. Empty directories can remain.

The local filesystem must support hard links within the target filesystem. No cross-process sandbox security is claimed. Symlink parents are rejected, but hostile concurrent filesystem mutation is outside this slice. Staging and create-only publication provide exception/crash recovery, not power-loss durability or an atomic whole-directory swap. Do not run init or rollback concurrently with another writer.

## Remaining phases

This slice implements plan/install/doctor/rollback and validation of one task's attestations. It does not run configured commands, provision sandboxes, acquire remote task locks, create issues, verify artifact contents, deploy or merge. Next phases need executable sandbox limits, authenticated evidence/provenance, tracker-backed claims, cache keys incorporating command/toolchain/config/tree, subprocess limits, safe upgrades and fault-injected filesystem tests. scripts/vendor.sh is unchanged; its staged fail-closed rewrite requires a separate full source audit. GitHub template conversion and a release are separate approved actions.

Before accepting this change, run formatting, lint, typecheck, knip, the metric gate, coverage, legacy tests, factory fixtures and packed-package tests. No passing result is claimed by this document.
