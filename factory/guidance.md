# Factory v1 operating contract

Keep one canonical spec with acceptance criteria. Inspect open PRs before implementation; reuse existing work rather than duplicate it. Map the spec to a master issue, subissues and an explicit acyclic dependency graph. Every task has one owner. Direct tags determine ownership; never reassign a tagged task without its owner's explicit decision. Claim only when prerequisites are complete and the claim is exclusive. v1 validates a claim document, not a remote lock.

Work on an isolated branch/worktree or sandbox. Use fixture accounts/data only. Deny network and secrets by default. Set resource/time limits before executing tests. Commands in adoption config are reviewed argv descriptions, not authorization to execute them. Running dependency hooks, external writes, issue creation, status posting, provisioning and deployments each require explicit permission. Disable real-user outbound messaging in previews.

Run the configured checks on the exact candidate SHA. Record every required check, including skipped and N/A. Missing, failed, stale, skipped or N/A required checks are NO-GO. Check for duplicate PRs again and record a verifiable artifact. Preserve preview/release skill evidence, per-role coverage and cleanup. Bind human review and evidence to that same SHA; invalidate them after changes.

`slopgate --base <base> --json-out <evidence-file>` retains metric gating. `--json` and `--report` intentionally bypass it, even with --base. Never use either as the required metric gate. A report-only factory NO-GO exits 0 for adoption measurement; enforce mode must be explicitly approved before treating it as CI enforcement.

Human review and final decision are mandatory. A validated evidence document is an attestation, not proof that commands ran, artifacts are truthful or permissions were obtained. Independently verify artifacts and current PR/head state. Never merge, enable auto-merge or delegate merging. A GO is not permission to deploy, publish, spend or write externally.

Use the task's benchmark fields to record observed onboarding seconds, CI wall time, review rounds, escaped defects and cost per accepted change with currency. Null means unmeasured, not zero. Record the measurement window, timer logs, invoice basis and acceptance denominator alongside the evidence artifact. Do not invent baselines or claim gains before a measured report-only pilot.
