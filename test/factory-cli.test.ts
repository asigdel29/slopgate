// Exercise adoption through real subprocesses in a clean external repository.
import { expect, test } from "bun:test";
import { link, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PACKAGE_DIR } from "../src/config.ts";
import { digest, json, JOURNAL, MANIFEST } from "../src/factory-plan.ts";

/** Run the public entrypoint without a shell or inherited application secrets. */
async function cli(root: string, ...args: string[]) {
	const bun = Bun.which("bun");
	if (!bun) throw new Error("Bun executable is required for CLI acceptance");
	const process = Bun.spawn(
		[bun, join(PACKAGE_DIR, "bin/slopgate.ts"), "factory", ...args, "--root", root],
		{
			cwd: root,
			env: { PATH: Bun.env.PATH ?? "", HOME: root, TMPDIR: tmpdir() },
			stdout: "pipe",
			stderr: "pipe",
		},
	);
	const [stdout, stderr, code] = await Promise.all([
		new Response(process.stdout).text(),
		new Response(process.stderr).text(),
		process.exited,
	]);
	return { stdout, stderr, code };
}

/** Confirm approval, rerun, drift and exact task evidence behavior at the CLI boundary. */
test("external repository CLI adoption and evidence matrix", async () => {
	const root = await mkdtemp(join(tmpdir(), "factory-cli-"));
	try {
		await Bun.$`git init -q ${root}`.quiet();
		await writeFile(
			join(root, "package.json"),
			json({ private: true, scripts: { test: "bun test" } }),
		);
		const config = JSON.parse(
			await readFile(join(PACKAGE_DIR, "examples/factory/adoption.json"), "utf8"),
		);
		const configPath = join(root, "factory.adoption.json");
		const planPath = join(root, "reviewed-plan.json");
		await writeFile(configPath, json(config));
		const first = await cli(root, "plan");
		expect(first.code).toBe(0);
		expect(
			JSON.parse(first.stdout).files.every((file: { state: string }) => file.state === "create"),
		).toBe(true);
		expect(await Bun.file(join(root, MANIFEST)).exists()).toBe(false);
		await writeFile(planPath, first.stdout);
		expect((await cli(root, "init", "--plan", planPath)).code).toBe(2);
		expect(await Bun.file(join(root, MANIFEST)).exists()).toBe(false);
		expect((await cli(root, "init", "--plan", planPath, "--approve")).code).toBe(0);
		expect((await cli(root, "doctor")).code).toBe(0);
		const before = await readFile(join(root, MANIFEST), "utf8");
		const again = await cli(root, "plan");
		expect(again.code).toBe(0);
		expect(
			JSON.parse(again.stdout).files.every((file: { state: string }) => file.state === "unchanged"),
		).toBe(true);
		await writeFile(planPath, again.stdout);
		expect((await cli(root, "init", "--plan", planPath, "--approve")).code).toBe(0);
		expect(await readFile(join(root, MANIFEST), "utf8")).toBe(before);

		const task = JSON.parse(
			await readFile(join(PACKAGE_DIR, "examples/factory/task.json"), "utf8"),
		);
		const evidence = JSON.parse(
			await readFile(join(PACKAGE_DIR, "examples/factory/evidence.json"), "utf8"),
		);
		const taskPath = join(root, "task.json");
		const evidencePath = join(root, "evidence.json");
		evidence.configSha256 = digest(json(config));
		evidence.checks[0].status = "pass";
		evidence.review.status = "approved";
		evidence.review.human = true;
		await writeFile(taskPath, json(task));
		const args = [
			"check",
			"--config",
			configPath,
			"--task",
			taskPath,
			"--evidence",
			evidencePath,
			"--sha",
			task.headSha,
		];
		for (const mode of ["report-only", "enforce"]) {
			config.mode = mode;
			await writeFile(configPath, json(config));
			evidence.configSha256 = digest(json(config));
			for (const status of ["pass", "fail", "skipped", "na"]) {
				evidence.checks[0].status = status;
				await writeFile(evidencePath, json(evidence));
				const result = await cli(root, ...args);
				expect(JSON.parse(result.stdout).verdict).toBe(status === "pass" ? "GO" : "NO-GO");
				expect(result.code).toBe(mode === "enforce" && status !== "pass" ? 1 : 0);
			}
		}
		evidence.checks[0].status = "pass";
		for (const mutation of ["sha", "task", "config", "review", "duplicate", "missing"]) {
			const bad = structuredClone(evidence);
			if (mutation === "sha") bad.headSha = "c".repeat(40);
			if (mutation === "task") bad.taskId = "fixture-other-task";
			if (mutation === "config") bad.configSha256 = "0".repeat(64);
			if (mutation === "review") bad.review.human = false;
			if (mutation === "duplicate") bad.duplicatePrCheck.status = "reuse";
			if (mutation === "missing") bad.checks = [];
			await writeFile(evidencePath, json(bad));
			const result = await cli(root, ...args);
			expect(result.code).toBe(1);
			expect(JSON.parse(result.stdout).verdict).toBe("NO-GO");
		}

		const guidance = join(root, ".slopgate/guidance.md");
		const original = await readFile(guidance, "utf8");
		await writeFile(guidance, "fixture local edit\n");
		expect((await cli(root, "doctor")).code).toBe(1);
		expect((await cli(root, "rollback", "--approve")).code).toBe(2);
		expect(await readFile(guidance, "utf8")).toBe("fixture local edit\n");
		await writeFile(guidance, original);
		expect((await cli(root, "rollback")).code).toBe(2);
		expect((await cli(root, "rollback", "--approve")).code).toBe(0);
		expect(await Bun.file(join(root, MANIFEST)).exists()).toBe(false);
		expect(await Bun.file(join(root, "package.json")).exists()).toBe(true);

		const stage = join(root, ".slopgate/stage-fixture");
		await mkdir(stage);
		const content = "fixture recovery\n";
		const manifest = {
			version: 1,
			files: [{ path: ".slopgate/guidance.md", sha256: digest(content) }],
		};
		await writeFile(join(stage, "0"), content);
		await writeFile(join(stage, "manifest"), json(manifest));
		await link(join(stage, "0"), guidance);
		await writeFile(join(root, JOURNAL), json({ version: 1, stage: "stage-fixture", manifest }));
		expect((await cli(root, "doctor")).code).toBe(1);
		expect((await cli(root, "rollback", "--approve")).code).toBe(0);
		expect(await Bun.file(guidance).exists()).toBe(false);
		expect(await Bun.file(join(root, JOURNAL)).exists()).toBe(false);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}, 60000);
