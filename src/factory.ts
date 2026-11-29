import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { adoption, json, plan } from "./factory-plan.ts";
import { readJson } from "./factory-schema.ts";
import { doctor, install, rollback } from "./factory-install.ts";
import { check } from "./factory-evidence.ts";

const USAGE = `slopgate factory <plan|init|doctor|check|rollback> [flags]
  --root       Existing target repository (default .)
  --config     Explicit adoption config (plan/init: factory.adoption.json; check: .slopgate/adoption.json)
  --plan       Reviewed JSON stdout from plan; required for init
  --approve    Approve local installation or rollback, not external writes
  --task       Task DAG and claim for check
  --evidence   Evidence attestations for check
  --sha        Independently verified expected commit for check

plan writes only JSON to stdout. Redirect it outside the managed paths.
init never overwrites; no --force. doctor returns 1 on drift.
check prints GO/NO-GO; report-only returns 0, enforce returns 1 for NO-GO.
Neither a GO nor --approve permits merge, deployment or external writes.
Legacy init/gate flags are unchanged. --json is report-only;
--base --json-out preserves metric gating.`;

const ALLOWED: Record<string, string[]> = {
	plan: ["root", "config"],
	init: ["root", "config", "plan", "approve"],
	doctor: ["root"],
	rollback: ["root", "approve"],
	check: ["root", "config", "task", "evidence", "sha"],
};

function options(command: string, args: string[]) {
	const { values } = parseArgs({
		args,
		options: {
			root: { type: "string", default: "." },
			config: { type: "string" },
			plan: { type: "string" },
			approve: { type: "boolean", default: false },
			task: { type: "string" },
			evidence: { type: "string" },
			sha: { type: "string" },
		},
	});
	for (const [key, value] of Object.entries(values)) {
		if (value !== undefined && value !== false && !ALLOWED[command]?.includes(key)) {
			throw new Error(`--${key} is not valid for ${command}`);
		}
	}
	return values;
}
type Options = ReturnType<typeof options>;

async function runDoctor(root: string): Promise<number> {
	const problems = await doctor(root);
	console.log(json({ problems, ok: problems.length === 0 }));
	return problems.length ? 1 : 0;
}

async function runRollback(root: string, values: Options): Promise<number> {
	if (!values.approve)
		throw new Error("rollback requires --approve and exclusive access to the target");
	await rollback(root);
	console.log(json({ rolledBack: true }));
	return 0;
}

async function runAdoption(command: string, root: string, values: Options): Promise<number> {
	const config = await adoption(resolve(values.config ?? join(root, "factory.adoption.json")));
	if (command === "plan") {
		console.log(json(await plan(root, config)));
		return 0;
	}
	if (!values.approve || !values.plan) {
		throw new Error("init requires --approve and --plan; run and review plan first");
	}
	await install(root, config, await readJson(resolve(values.plan)));
	console.log(json({ installed: true }));
	return 0;
}

async function runCheck(root: string, values: Options): Promise<number> {
	const config = await adoption(resolve(values.config ?? join(root, ".slopgate/adoption.json")));
	if (!values.task || !values.evidence || !values.sha) {
		throw new Error("check requires --task, --evidence and --sha");
	}
	const result = await check(config, resolve(values.task), resolve(values.evidence), values.sha);
	console.log(json(result));
	return config.mode === "enforce" && result.verdict === "NO-GO" ? 1 : 0;
}

export async function runFactory(argv: string[]): Promise<number> {
	if (argv.includes("--help") || argv.includes("-h")) {
		console.log(USAGE);
		return 0;
	}
	const [command, ...rest] = argv;
	if (!command || !Object.hasOwn(ALLOWED, command)) {
		throw new Error("unknown factory command; use factory --help");
	}
	const values = options(command, rest);
	const root = resolve(values.root);
	if (command === "doctor") return runDoctor(root);
	if (command === "rollback") return runRollback(root, values);
	if (command === "check") return runCheck(root, values);
	return runAdoption(command, root, values);
}
