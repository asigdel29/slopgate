// All identifiers and data in this suite are invented fixtures.
import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PACKAGE_DIR } from "../src/config.ts";
import { adoption, digest, json, plan } from "../src/factory-plan.ts";
import { doctor, install, rollback } from "../src/factory-install.ts";
import { check } from "../src/factory-evidence.ts";
import { runFactory } from "../src/factory.ts";
import { parseOptions } from "../src/cli.ts";

async function fixture(run: (root: string) => Promise<void>): Promise<void> {
	const root = await mkdtemp(join(tmpdir(), "slopgate-factory-"));
	try {
		await run(root);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}
const config = await adoption(join(PACKAGE_DIR, "examples/factory/adoption.json"));
const sha = "b".repeat(40);

async function evidenceFixture(root: string) {
	const task = JSON.parse(await readFile(join(PACKAGE_DIR, "examples/factory/task.json"), "utf8"));
	const evidence = JSON.parse(
		await readFile(join(PACKAGE_DIR, "examples/factory/evidence.json"), "utf8"),
	);
	evidence.configSha256 = digest(json(config));
	evidence.checks[0].status = "pass";
	evidence.review.status = "approved";
	evidence.review.human = true;
	const taskPath = join(root, "task.json");
	const evidencePath = join(root, "evidence.json");
	await writeFile(taskPath, json(task));
	await writeFile(evidencePath, json(evidence));
	return { task, evidence, taskPath, evidencePath };
}

describe("factory acceptance slice", () => {
	test("dry plan, safe install, unchanged rerun, doctor and rollback", async () =>
		fixture(async (root) => {
			await writeFile(join(root, "package.json"), json({ scripts: { test: "bun test" } }));
			const first = await plan(root, config);
			expect(first.files.every((file) => file.state === "create")).toBe(true);
			expect(await Bun.file(join(root, ".slopgate/adoption.json")).exists()).toBe(false);
			await install(root, config, first);
			expect(await doctor(root)).toEqual([]);
			const bytes = await readFile(join(root, ".slopgate/manifest.json"), "utf8");
			const again = await plan(root, config);
			expect(again.files.every((file) => file.state === "unchanged")).toBe(true);
			await install(root, config, again);
			expect(await readFile(join(root, ".slopgate/manifest.json"), "utf8")).toBe(bytes);
			await rollback(root);
			expect(await Bun.file(join(root, ".slopgate/adoption.json")).exists()).toBe(false);
			expect(await Bun.file(join(root, "package.json")).exists()).toBe(true);
		}));

	test("existing conflict is preserved and stale plan performs no install", async () =>
		fixture(async (root) => {
			const first = await plan(root, config);
			await mkdir(join(root, ".slopgate"));
			await writeFile(join(root, ".slopgate/guidance.md"), "fixture local edit");
			await expect(install(root, config, first)).rejects.toThrow("stale");
			const conflict = await plan(root, config);
			await expect(install(root, config, conflict)).rejects.toThrow("conflicts");
			expect(await readFile(join(root, ".slopgate/guidance.md"), "utf8")).toBe(
				"fixture local edit",
			);
		}));

	test("symlink parents are rejected and drift blocks rollback", async () =>
		fixture(async (root) => {
			await mkdir(join(root, "outside"));
			await symlink(join(root, "outside"), join(root, ".claude"));
			await expect(plan(root, config)).rejects.toThrow("unsafe parent");
			await rm(join(root, ".claude"));
			await install(root, config, await plan(root, config));
			await writeFile(join(root, ".slopgate/guidance.md"), "fixture changed");
			expect(await doctor(root)).toContain("drift: .slopgate/guidance.md");
			await expect(rollback(root)).rejects.toThrow("no files removed");
			expect(await Bun.file(join(root, ".slopgate/adoption.json")).exists()).toBe(true);
		}));

	test("one task evidence, skipped checks, stale SHA, cycles and tagged owners", async () =>
		fixture(async (root) => {
			const f = await evidenceFixture(root);
			expect((await check(config, f.taskPath, f.evidencePath, sha)).verdict).toBe("GO");
			f.evidence.checks[0].status = "skipped";
			await writeFile(f.evidencePath, json(f.evidence));
			expect((await check(config, f.taskPath, f.evidencePath, sha)).verdict).toBe("NO-GO");
			expect((await check(config, f.taskPath, f.evidencePath, "c".repeat(40))).failures).toContain(
				"stale task/evidence SHA",
			);
			f.task.tasks[0].dependsOn = ["fixture-task"];
			f.task.tasks[0].owner = "fixture-other";
			await writeFile(f.taskPath, json(f.task));
			const result = await check(config, f.taskPath, f.evidencePath, sha);
			expect(result.failures).toContain("dependency cycle: fixture-task");
			expect(result.failures).toContain("tagged owner reassigned: fixture-task");
		}));

	test("unknown config keys, no auto-merge, command approval and mode semantics", async () =>
		fixture(async (root) => {
			const path = join(root, "factory.adoption.json");
			await writeFile(path, json({ ...config, autoMerge: true }));
			await expect(adoption(path)).rejects.toThrow("constant");
			await writeFile(path, json({ ...config, typo: true }));
			await expect(adoption(path)).rejects.toThrow("unknown key");
			await writeFile(path, json(config));
			await expect(runFactory(["init", "--root", root])).rejects.toThrow("--approve");
			const f = await evidenceFixture(root);
			f.evidence.checks[0].status = "skipped";
			await writeFile(f.evidencePath, json(f.evidence));
			const args = [
				"check",
				"--root",
				root,
				"--config",
				path,
				"--task",
				f.taskPath,
				"--evidence",
				f.evidencePath,
				"--sha",
				sha,
			];
			expect(await runFactory(args)).toBe(0);
			await writeFile(path, json({ ...config, mode: "enforce" }));
			expect(await runFactory(args)).toBe(1);
			expect(parseOptions(["--base", "main", "--json-out", "fixture.json"]).json).toBe(false);
			expect(parseOptions(["--base", "main", "--json"]).json).toBe(true);
		}));

	test("CLI dispatches factory help without changing legacy gate help", async () => {
		const cli = join(PACKAGE_DIR, "bin/slopgate.ts");
		const factory = await Bun.$`bun ${cli} factory --help`.quiet();
		expect(factory.stdout.toString()).toContain("plan|init|doctor|check|rollback");
		const legacy = await Bun.$`bun ${cli} --help`.quiet();
		expect(legacy.stdout.toString()).toContain("--json-out");
	});

	test(
		"packed package includes factory assets and installs away from the source",
		async () =>
			fixture(async (root) => {
				// npm/tar are explicit test prerequisites. Missing tools fail, never silently skip.
				const packed = await Bun.$`npm pack --ignore-scripts --json --pack-destination ${root}`
					.cwd(PACKAGE_DIR)
					.quiet();
				const metadata = JSON.parse(packed.stdout.toString());
				const archive = join(root, metadata[0].filename);
				await Bun.$`tar -xzf ${archive} -C ${root}`.quiet();
				const cli = join(root, "package/bin/slopgate.ts");
				const target = join(root, "fixture-target");
				await mkdir(target);
				const configPath = join(root, "package/examples/factory/adoption.json");
				const out =
					await Bun.$`bun ${cli} factory plan --root ${target} --config ${configPath}`.quiet();
				const planPath = join(root, "approved-plan.json");
				await writeFile(planPath, out.stdout);
				await Bun.$`bun ${cli} factory init --root ${target} --config ${configPath} --plan ${planPath} --approve`.quiet();
				await Bun.$`bun ${cli} factory doctor --root ${target}`.quiet();
				expect(
					await Bun.file(join(target, ".slopgate/schemas/evidence.v1.schema.json")).exists(),
				).toBe(true);
				await Bun.$`bun ${cli} factory rollback --root ${target} --approve`.quiet();
			}),
		60000,
	);
});
