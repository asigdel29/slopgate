import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { adoption, json, plan } from "./factory-plan.ts";
import { readJson } from "./factory-schema.ts";
import { doctor, install, rollback } from "./factory-install.ts";
import { check } from "./factory-evidence.ts";

const USAGE = `slopgate factory <plan|init|doctor|check|rollback> [flags]
  --root <directory>   Existing target repository (default .)
  --config <file>      Explicit adoption config (plan/init: factory.adoption.json; check: .slopgate/adoption.json)
  --plan <file>        Reviewed JSON stdout from plan; required for init
  --approve           Approve local installation or rollback, not external writes
  --task <file>        Task DAG and claim for check
  --evidence <file>    Evidence attestations for check
  --sha <commit>      Independently verified expected commit for check

plan writes only JSON to stdout. Redirect it outside the managed paths.
init never overwrites; no --force. doctor returns 1 on drift.
check prints GO/NO-GO; report-only returns 0, enforce returns 1 for NO-GO.
Neither a GO nor --approve permits merge, deployment or external writes.
Legacy init/gate flags are unchanged. --json is report-only;
--base <ref> --json-out <file> preserves metric gating.`;

export async function runFactory(argv: string[]): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) { console.log(USAGE); return 0; }
  const [command, ...rest] = argv;
  if (!command || !["plan", "init", "doctor", "check", "rollback"].includes(command)) throw new Error("unknown factory command; use factory --help");
  const { values } = parseArgs({ args: rest, options: {
    root: { type: "string", default: "." }, config: { type: "string" },
    plan: { type: "string" }, approve: { type: "boolean", default: false },
    task: { type: "string" }, evidence: { type: "string" }, sha: { type: "string" },
  } });
  const allowed: Record<string, string[]> = {
    plan: ["root", "config"], init: ["root", "config", "plan", "approve"],
    doctor: ["root"], rollback: ["root", "approve"], check: ["root", "config", "task", "evidence", "sha"],
  };
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== false && !allowed[command]?.includes(key)) throw new Error(`--${key} is not valid for ${command}`);
  const root = resolve(values.root);
  if (command === "doctor") {
    const problems = await doctor(root); console.log(json({ problems, ok: problems.length === 0 })); return problems.length ? 1 : 0;
  }
  if (command === "rollback") {
    if (!values.approve) throw new Error("rollback requires --approve and exclusive access to the target");
    await rollback(root); console.log(json({ rolledBack: true })); return 0;
  }
  const fallback = command === "check" ? ".slopgate/adoption.json" : "factory.adoption.json";
  const config = await adoption(resolve(values.config ?? join(root, fallback)));
  if (command === "plan") { console.log(json(await plan(root, config))); return 0; }
  if (command === "init") {
    if (!values.approve || !values.plan) throw new Error("init requires --approve and --plan; run and review plan first");
    await install(root, config, await readJson(resolve(values.plan))); console.log(json({ installed: true })); return 0;
  }
  if (!values.task || !values.evidence || !values.sha) throw new Error("check requires --task, --evidence and --sha");
  const result = await check(config, resolve(values.task), resolve(values.evidence), values.sha);
  console.log(json(result));
  return config.mode === "enforce" && result.verdict === "NO-GO" ? 1 : 0;
}
