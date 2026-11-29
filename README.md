# slopgate

[![CI](https://github.com/asigdel29/slopgate/actions/workflows/ci.yml/badge.svg)](https://github.com/asigdel29/slopgate/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Slopgate measures code degradation and gates changes in CI. It also provides a reviewed, create-only bootstrap for a team's agent workflow.

## Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Usage](#usage)
- [Configuration](#configuration)
- [Tests](#tests)
- [Project structure](#project-structure)
- [Safety](#safety)
- [Documentation](#documentation)
- [Contributions](#contributions)
- [Security](#security)
- [License](#license)
- [Acknowledgements](#acknowledgements)

## Overview

Slopgate implements structural erosion and deduplicated verbosity from [SlopCodeBench](https://arxiv.org/abs/2603.24755) for TypeScript, Swift, and Kotlin. These measurements complement tests, lint, type checks, and review. They do not prove correctness.

The factory commands plan and install generic guidance, then validate task and evidence documents. They do not run agents, execute configured checks, provision sandboxes, or write to issue trackers. This is a bootstrap and validation layer, not a deployed software factory.

## Features

- Measure complexity mass in callables over cyclomatic complexity 10.
- Count the union of rule-flagged and duplicated source lines.
- Gate metric changes against a Git revision.
- Stop new or growing hot callables with an optional ratchet.
- Copy agent rules, skills, metric configuration, and a CI example with legacy `init`.
- Plan, install, inspect, and roll back factory guidance with explicit approval and ownership checksums.
- Validate task dependencies, tagged ownership, and evidence tied to an exact commit and adoption configuration.

## Architecture

```mermaid
flowchart LR
  CLI[CLI dispatcher] --> Gate[Metric gate]
  Gate --> Scan[ast-grep and jscpd]
  Scan --> Verdict[Metrics and delta verdict]
  CLI --> Init[Legacy kit installer]
  CLI --> Factory[Factory commands]
  Factory --> Local[Plan, owned files, doctor, rollback]
  Factory --> Evidence[Task and evidence validation]
  Evidence --> Human[Human review and decision]
```

`bin/slopgate.ts` selects the metric gate, legacy `init`, or factory commands. The metric engine and factory evidence validator are separate paths. Factory evidence does not run the metric gate.

## Requirements

- [Bun](https://bun.sh) to run the TypeScript CLI. Use the version in [.bun-version](.bun-version) for development.
- Git history for the base and head when gating changes. Fetch full history in CI.
- The pinned ast-grep and jscpd dependencies in [package.json](package.json). Slopgate uses ast-grep's platform binary without its postinstall script.
- For factory installation, an existing target directory on a filesystem with hard-link support. Stop other writers during installation and rollback.

## Quick start

Run these commands in the repository that you want to measure, not in Slopgate's own package directory. Review copied files before enabling CI.

1. Install from GitHub. Pin an approved commit for repeatable adoption.

   ```sh
   bun add -d github:asigdel29/slopgate
   ```

2. Copy the metric configuration, workflow, agent rules, and skills. Existing paths are skipped.

   ```sh
   bunx slopgate init
   ```

3. Set the language include and exclude globs in `slop.config.json`. Add the rule-loading instruction printed by `init` to your team's `AGENTS.md`.
4. Measure the repository without enforcing a verdict.

   ```sh
   bunx slopgate --report
   ```

5. Fetch the base history, then gate the change.

   ```sh
   git fetch origin main
   bunx slopgate --base origin/main --json-out slop-metrics.json
   ```

For factory adoption, use the [factory runbook](docs/runbook.md). Factory `init` is a different installer and does not install the legacy CI kit.

## Usage

- `bunx slopgate --report`: print metrics without enforcing the verdict.
- `bunx slopgate --json`: print JSON without enforcing the verdict.
- `bunx slopgate --base origin/main`: gate against the base revision.
- `bunx slopgate --base origin/main --json-out slop-metrics.json`: gate and save the same scan's metrics.
- `bunx slopgate init --help`: inspect legacy kit options. Legacy `--force` overwrites existing paths.
- `bunx slopgate factory --help`: inspect `plan`, `init`, `doctor`, `check`, and `rollback`. Factory installation has no force mode.

`--json` and `--report` bypass the metric verdict even with `--base`. Do not use either as a required CI gate. Factory `check` in report-only mode also exits 0 for a valid NO-GO result.

## Configuration

- [examples/slop.config.json](examples/slop.config.json): language globs, delta limits, optional absolute limits, hot-callable ratchet, and rule-pack calibration. Copy to `slop.config.json`.
- [examples/slopgate.yml](examples/slopgate.yml): CI example. Keep `fetch-depth: 0` and gate against the PR base SHA with `--json-out`.
- [examples/factory/adoption.json](examples/factory/adoption.json): invented factory fixture. Replace its source pin, components, owners, and command arguments before adoption.
- [factory/schemas](factory/schemas): versioned adoption, task, and evidence contracts.

The default metric delta limits are erosion `0.0053` and verbosity `0.0022`. Absolute thresholds are optional. Do not raise a limit to make a failed build pass. See the [metric design](docs/design/metrics.md) for calibration and parser limits.

## Tests

In a Slopgate checkout:

```sh
bun install --frozen-lockfile
bun run check
bun test test/factory.test.ts test/factory-recovery.test.ts test/factory-cli.test.ts test/factory-guards.test.ts
```

`check` runs formatting checks, lint, typecheck, Knip, the metric gate, and coverage. `bun test` runs the full test suite separately. The factory CLI suite uses a temporary external Git repository. The factory suites also test the packed package.

Commands are verification instructions, not a claim that this documentation revision passed them. The factory acceptance workflow is path-filtered and does not run for a documentation-only change.

## Project structure

```text
slopgate/
  bin/          CLI dispatcher
  src/          Metric engine, legacy installer, and factory commands
  structural/   Callable and decision-point queries
  rules/        Verbosity rules and port ledger
  factory/      Bootstrap entrypoint, guidance, adapters, and schemas
  examples/     Metric config, CI workflow, and factory fixtures
  test/         Unit, CLI, recovery, package, and policy tests
  scripts/      Development checks, coverage gate, and vendoring
  vendor/       Vendored metric-gate wrapper
  docs/         Runbook and mechanism-specific design docs
```

## Safety

- Review a factory plan before approving local installation. Approval does not permit external writes.
- Preserve conflicting or edited files. Factory installation never overwrites them.
- Independently verify source pins, test results, artifacts, and the current PR head. Evidence validation checks attestations, not their truth.
- Keep human review and the final decision tied to the tested SHA. A GO never permits merging or deployment.
- Keep credentials, customer data, private memory, and private company guidance out of this public repository.

See the [factory design and limits](docs/design/factory.md).

## Documentation

- [Factory bootstrap](factory/BOOTSTRAP.md): the entrypoint for agents adopting a pinned checkout.
- [Runbook](docs/runbook.md): adoption, evidence checks, rollback, and troubleshooting.
- [Metric design](docs/design/metrics.md): formulas, flags, thresholds, parser behavior, and rule-pack limits.
- [Factory design](docs/design/factory.md): installed paths, ownership, recovery, evidence, and remaining phases.
- [Operating contract](factory/guidance.md): task ownership, permissions, review, and measurement rules.
- [Rule port ledger](rules/PORTING.md): shipped verbosity rules and pending language ports.
- [Contributor instructions](AGENTS.md): repository map and development rules.

Each design document owns one mechanism. The runbook owns procedures. If the code and a document disagree, correct the document to describe the current code.

## Contributions

Inspect open issues and PRs before implementation. Reuse overlapping work. Read [AGENTS.md](AGENTS.md) and matching rules in [.github/instructions](.github/instructions) before editing. Run `bun run check`, review the diff, simplify it, and open a draft PR against `main`. Keep changes scoped; do not rebase or force-push a published branch.

## Security

Do not put credentials or customer data in issues, evidence files, or logs. Report vulnerabilities through an available private GitHub reporting channel, not a public issue. Do not assume artifact links or configured commands are trusted.

## License

MIT. See [LICENSE](LICENSE). Keep the licenses of copied third-party skills.

## Acknowledgements

[SlopCodeBench](https://arxiv.org/abs/2603.24755) by Orlanski et al. supplies the metric definitions. [SprocketLab/slop-code-bench](https://github.com/SprocketLab/slop-code-bench) is the Python reference implementation. Slopgate is an independent implementation and is not affiliated with the paper's authors.
