# Metric design

Slopgate gates changes in structural erosion and verbosity. The base and head use the same engine, configuration, and rule pack in one run.

## Contents

- [Definitions](#definitions)
- [Complexity counting](#complexity-counting)
- [Limits and calibration](#limits-and-calibration)
- [Hot-callable ratchet](#hot-callable-ratchet)
- [CLI contract](#cli-contract)
- [Rule-pack limits](#rule-pack-limits)
- [Environment and vendoring](#environment-and-vendoring)

## Definitions

The definitions come from [SlopCodeBench](https://arxiv.org/abs/2603.24755), equations 2 to 4. CC is cyclomatic complexity. SLOC is source lines of code.

```text
mass(f) = CC(f) * sqrt(SLOC(f))
erosion = sum(mass(f) for CC(f) > 10) / sum(mass(f))
verbosity = count(rule-flagged source lines union duplicated source lines) / LOC
```

The square root limits the effect of size on complexity mass. The erosion cutoff is fixed at CC greater than 10. The verbosity union counts a line once even when both detectors flag it. Blank and comment-only lines are excluded from LOC.

The report lists callables with the highest complexity mass. Inspect those first when erosion increases. Metrics describe structure, not functional correctness or security.

## Complexity counting

ast-grep finds decision points and assigns them to the innermost enclosing named callable. Decision points include conditions, loops, cases, catches, ternaries, and short-circuit operators.

- Inline closures are not separate callables. Their decisions belong to the enclosing callable. Counting each callback separately would dilute erosion.
- Named nested functions are separate callables. Their decisions do not also count against the parent.
- Swift computed properties, including SwiftUI `var body`, are measured. Swift `guard` and `for ... where` contribute decisions.
- Swift optional-binding lists count extra short-circuit decisions. A mixed list such as `if let x = a, z > 0` remains a known undercount.
- Kotlin functions with bodies, secondary constructors, `init` blocks, and accessors with bodies are callables. Compose and trailing lambdas fold into their owner.
- Each conditional Kotlin `when` arm counts once. `1, 2 ->` is one decision; `else ->` is not a decision. Kotlin safe calls and `try` are not counted.
- Default branches, plain `else`, and optional chaining are not additional decision points.

See [src/callables.ts](../../src/callables.ts), [structural](../../structural), and [test/metrics.test.ts](../../test/metrics.test.ts).

## Limits and calibration

`maxDelta` limits each change, relative to the base. The defaults are erosion `0.0053` and verbosity `0.0022`. The original README derived these defaults from the paper's median human per-commit velocities. Treat that calibration as a starting point, not proof that a change is human-written or safe.

`thresholds` adds optional absolute backstops. The paper's panel means, erosion `0.34` and verbosity `0.19`, are not defaults. That panel used Python repositories, not these language implementations. Do not apply those absolute means as universal ceilings.

With delta limits or the hot-callable ratchet enabled, supply `--base`. Fetch full history. When no merge base exists, Slopgate warns and uses the supplied base commit itself. This can suit a PR merge commit but is not a substitute for history on a branch tip.

When an absolute threshold is set, `calibratedAtRulePackVersion` must match `rules/VERSION`. A rule change can move the absolute score. Comparing the base and head with the same pack avoids comparing different rule versions. Never raise a ceiling to hide a failed change.

## Hot-callable ratchet

Set `hotCallables` to `true` and supply `--base`. Every head callable over CC 10 must have a matching base callable without increased complexity. A new hot callable fails. Existing hot callables that stay level or shrink pass.

Matching uses file and parser name. Same-named callables in a file match by descending complexity rank. A uniquely named function moved between files retains its history. A renamed function reads as new.

For an intentional exemption, put `slopgate-allow: <reason>` in a comment directly before the callable. Review the reason. JSON output lists ratchet offenders under `hot`. See [src/hot.ts](../../src/hot.ts).

## CLI contract

- `--root <dir>` sets the measured repository. The default is the current directory.
- `--config <path>` selects configuration. The default is `<root>/slop.config.json`.
- `--base <ref>` measures the base and gates the delta.
- `--report` prints a report and bypasses the verdict.
- `--json` prints JSON and bypasses the verdict.
- `--json-out <path>` saves JSON without bypassing the verdict.

Exit 0 means pass, help, or a completed report-only run. Exit 1 means a metric verdict failure. Exit 2 means an invocation, configuration, or analyzer error. Report-only flags do not turn analyzer errors into success.

JSON contains head metrics at the top level, `base` for the base metrics, `hot` for the ratchet, and `detail` for supporting counts. `base` is null without `--base`. `hot` is null when the ratchet is off. Unknown configuration keys and invalid types fail validation. `$comment` and `$schema` are allowed. `hotCallables` is optional.

Use `slopgate --base "$BASE_SHA" --json-out slop-metrics.json` in CI. Do not add `--json` or `--report` to that command. See [src/cli.ts](../../src/cli.ts) and [examples/slopgate.yml](../../examples/slopgate.yml).

## Rule-pack limits

Clone detection and rule-flagged verbosity are separate inputs. The language rule ports are incomplete. The [port ledger](../../rules/PORTING.md) records shipped, inapplicable, and pending rules. Do not interpret a low verbosity score as complete coverage of the paper's Python rules.

Kotlin does not use the `redundant-bool-comparison` rule: `x == true` is an idiomatic nullable-Boolean check, and this scan has no type information. New rules need fixtures and a rule-pack version change when their results change.

This is an independent implementation of the paper's metrics, not the full benchmark harness. Verbosity uses the paper's deduplicated union, not the reference implementation's fallback sum of two ratios.

## Environment and vendoring

- `SLOP_RULES_DIR` selects a rule pack with `VERSION` and language directories.
- `SLOP_AST_GREP` selects an ast-grep binary.
- `SLOP_JSCPD` selects a jscpd binary.

Keep analyzer versions pinned for repeatable measurements. From a Slopgate checkout, `scripts/vendor.sh /path/to/repo` copies the engine to the target's `scripts/slop/`, installs a wrapper, and records the revision in `VENDOR.md`. It seeds `scripts/slop.config.json` once. Exclude vendored code from formatters and linters.

The vendoring script is a separate legacy path. It does not inherit the factory installer's transaction, ownership, or rollback guarantees. Dependency installation can still need network access.
