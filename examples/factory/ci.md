# CI template, not an installed workflow

Use a pinned approved package/checkout, read-only repository permissions and full base history. Review the target's actual commands first. Run checks in an isolated sandbox with denied network/secrets unless explicitly approved. Required checks that did not run are failures, not success. Upload logs with the exact tested commit and record status and artifact references for every check.

Metric command: `bun /approved/slopgate/bin/slopgate.ts --root /target --base <verified-base> --json-out /review/slop.json`. Do not add --json or --report to this required gate.

Evidence command: `bun /approved/slopgate/bin/slopgate.ts factory check --root /target --task /review/task.json --evidence /review/evidence.json --sha <verified-head>`. First pilot in report-only mode and consume the verdict, not the exit code. Only a human-approved config change to enforce mode makes NO-GO exit 1. Never combine report-only exit 0 with required-check enforcement.

Cache design for a later executable runner: include verified tree/base SHA, lockfile digest, toolchain versions, platform, command argv, component selection, adoption-config hash and rule-pack version. Never reuse test/review evidence across SHAs. No cache implementation is claimed here.

Do not run this job with deploy or write tokens. Publishing artifacts externally, preview deployment and status posting require separate permission. This template does not merge, deploy, spend or enable branch protection.
