# Factory runbook

Adopt factory guidance through a reviewed dry run. Approval applies only to local installation or rollback, not to command execution or external writes.

## Contents

- [Prepare](#prepare)
- [Plan and install](#plan-and-install)
- [Validate one task](#validate-one-task)
- [Roll back](#roll-back)
- [Troubleshoot](#troubleshoot)
- [Verify a change](#verify-a-change)

## Prepare

1. Obtain a Slopgate checkout at an independently approved commit. Compare `git rev-parse HEAD` with that commit. Keep required licenses.
2. Install the dependencies with `bun install --frozen-lockfile` in that checkout. Review dependency execution permissions first.
3. In your shell, set the paths. Replace the example target with an existing repository. Keep the review directory outside managed paths.

   ```sh
   SLOPGATE=/absolute/path/to/slopgate
   TARGET=/absolute/path/to/target-repo
   REVIEW=/absolute/path/to/adoption-review
   mkdir -p "$REVIEW"
   ```

4. Inspect the target's instructions, scripts, stack, components, owners, CI, and open PRs. Verify command arguments rather than inferring commands from lockfiles. Reuse overlapping work.
5. Copy `examples/factory/adoption.json` from the checkout to `$TARGET/factory.adoption.json`. If that file exists, preserve and review it instead of overwriting it.
6. Replace the fixture values with the approved Slopgate source pin, stack, component paths, owners, check arguments, adapters, and tracker. Keep `mode` as `report-only` for the pilot, approval fields enabled, and `autoMerge` false.

`sourcePin` is recorded, not independently authenticated by the CLI. The JSON examples are invented fixtures, not evidence from your team. Read [factory/BOOTSTRAP.md](../factory/BOOTSTRAP.md) and the [factory design](design/factory.md) before approval.

## Plan and install

1. Generate a fresh dry-run plan. This command runs no configured checks and performs no target writes. The shell writes the review file.

   ```sh
   bun "$SLOPGATE/bin/slopgate.ts" factory plan \
     --root "$TARGET" --config "$TARGET/factory.adoption.json" \
     > "$REVIEW/adoption-plan.json"
   ```

2. Review observations, `sourcePin`, `configSha256`, and every file state. Stop for conflicts or an interrupted transaction. Confirm exclusive access to the target.
3. After explicit local-install approval, apply that plan.

   ```sh
   bun "$SLOPGATE/bin/slopgate.ts" factory init \
     --root "$TARGET" --config "$TARGET/factory.adoption.json" \
     --plan "$REVIEW/adoption-plan.json" --approve
   ```

4. Inspect ownership and drift. Expect JSON with `ok: true` and no problems after a successful installation.

   ```sh
   bun "$SLOPGATE/bin/slopgate.ts" factory doctor --root "$TARGET"
   ```

5. Read `$TARGET/.slopgate/guidance.md` and the selected adapter files. For Codex, obtain approval to reference `.agents/slopgate-factory.md` from the target's `AGENTS.md`.

For a rerun, generate and review a new plan. Unchanged owned files require no changes. Do not reuse the original pre-install plan. Install the legacy metric/skills/CI kit separately with `slopgate init` if the team approves it.

## Validate one task

1. Create a spec with acceptance criteria, master issue, subissues, explicit dependencies, and one owner per task. Preserve direct-tag ownership. Verify prerequisites and check open PRs.
2. Create the isolated branch or sandbox with approved network, secret, resource, and time limits. Factory v1 does not create or enforce that environment.
3. Run the approved checks outside the validator on the exact candidate commit. Record real artifacts and skipped checks. Complete human review and a duplicate-PR check at that same SHA.
4. Prepare task and evidence documents using [task.json](../examples/factory/task.json) and [evidence.json](../examples/factory/evidence.json) as shape examples only. Replace fixture identities and artifacts. Copy `configSha256` from the plan for the same adoption configuration.
5. Set `CANDIDATE_SHA` to the independently verified full commit SHA. Validate the records.

   ```sh
   bun "$SLOPGATE/bin/slopgate.ts" factory check \
     --root "$TARGET" --task "$REVIEW/task.json" \
     --evidence "$REVIEW/evidence.json" --sha "$CANDIDATE_SHA"
   ```

Read the JSON `verdict`, not only the exit code. Report-only NO-GO exits 0. Enforce mode must be explicitly approved in the adoption configuration. For a separately reviewed configuration, pass `--config`; it must match the evidence hash. The default is `$TARGET/.slopgate/adoption.json`.

Changed code or configuration invalidates earlier evidence. Regenerate evidence and review at the new SHA and configuration. Independently verify artifact contents and tracker state. GO is not merge or deployment permission.

## Roll back

1. Stop other target writers. Inspect `factory doctor` output and preserve local edits.
2. After explicit rollback approval, run:

   ```sh
   bun "$SLOPGATE/bin/slopgate.ts" factory rollback --root "$TARGET" --approve
   ```

Ordinary rollback removes only checksum-matching owned files and their manifest. Interrupted-install recovery also checks staged hard-link identity. Conflicts stop deletion. Unowned files and empty directories remain. Do not delete a retained journal or stage to bypass recovery checks. After removal, `doctor` reports that no factory ownership manifest exists; that is expected for an uninstalled target.

## Troubleshoot

- Stale plan: preserve changes, regenerate the plan, review it, and obtain approval again.
- Existing path conflict: keep the file. Reconcile ownership manually; even identical unowned bytes are not adopted. No factory force mode exists.
- Drift or rollback conflict: preserve edits and compare them with the owned version. Do not discard edits to make the command succeed.
- Interrupted transaction: inspect the journal and stage, then use approved rollback with exclusive access.
- NO-GO with exit 0: report-only mode is active. Read the failures. Do not label the result as passed.
- Required skipped or N/A check: run the required check or resolve the configuration through review. Do not invent a passing artifact.

## Verify a change

In the Slopgate checkout, run `bun run check` and the factory suites listed in the [README](../README.md#tests). Inspect final-head CI and the changed-file list. Record the command, commit SHA, result, and artifacts. Do not treat an earlier green code commit as validation of a later documentation revision.

The factory acceptance workflow excludes documentation-only paths. Its absence on a docs PR is not a passing acceptance run. No tests or deployments are claimed by this runbook.
