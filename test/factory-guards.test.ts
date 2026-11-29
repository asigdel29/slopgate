import { expect, test } from "bun:test";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runFactory } from "../src/factory.ts";
import { adoption, exists, json, MANIFEST, owned, plan, safePath } from "../src/factory-plan.ts";
import type { Adoption } from "../src/factory-plan.ts";

function config(): Adoption {
	return {
		version: 1,
		sourcePin: "a".repeat(40),
		mode: "report-only",
		stack: ["typescript"],
		components: [{ id: "service", path: "src", owner: "builder" }],
		checks: [{ id: "unit", argv: ["bun", "test"], required: true }],
		adapters: [],
		tracker: "none",
		approvals: { install: true, externalWrites: true, deployment: true, humanDecision: true },
		autoMerge: false,
	};
}

async function fixture(run: (root: string) => Promise<void>): Promise<void> {
	const root = await realpath(await mkdtemp(join(tmpdir(), "factory-guards-")));
	try {
		await writeFile(join(root, "factory.adoption.json"), json(config()));
		await run(root);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}

test("in-process CLI installs, reports drift, preserves edits and rolls back only after repair", async () => {
	await fixture(async (root) => {
		expect(await runFactory(["plan", "--root", root])).toBe(0);
		const reviewed = join(root, "reviewed.json");
		await writeFile(reviewed, json(await plan(root, config())));
		expect(await runFactory(["init", "--root", root, "--approve", "--plan", reviewed])).toBe(0);
		expect(await runFactory(["doctor", "--root", root])).toBe(0);
		const guidance = join(root, ".slopgate/guidance.md");
		const original = await readFile(guidance, "utf8");
		await writeFile(guidance, "local edit\n");
		expect(await runFactory(["doctor", "--root", root])).toBe(1);
		await expect(runFactory(["rollback", "--root", root, "--approve"])).rejects.toThrow(
			"rollback conflict",
		);
		expect(await readFile(guidance, "utf8")).toBe("local edit\n");
		expect(await exists(join(root, MANIFEST))).toBe(true);
		await writeFile(guidance, original);
		expect(await runFactory(["rollback", "--root", root, "--approve"])).toBe(0);
		expect(await exists(guidance)).toBe(false);
		expect(await exists(join(root, MANIFEST))).toBe(false);
		expect(await runFactory(["doctor", "--root", root])).toBe(1);
		expect(await runFactory(["rollback", "--root", root, "--approve"])).toBe(0);
		expect(await adoption(join(root, "factory.adoption.json"))).toEqual(config());
	});
});

test("CLI rejects unknown commands, wrong-command flags and missing approval or check inputs", async () => {
	await expect(runFactory([])).rejects.toThrow("unknown factory command");
	await expect(runFactory(["unknown"])).rejects.toThrow("unknown factory command");
	await fixture(async (root) => {
		await expect(runFactory(["doctor", "--root", root, "--approve"])).rejects.toThrow(
			"--approve is not valid",
		);
		await expect(runFactory(["rollback", "--root", root])).rejects.toThrow(
			"rollback requires --approve",
		);
		await expect(
			runFactory(["check", "--root", root, "--config", join(root, "factory.adoption.json")]),
		).rejects.toThrow("check requires --task");
		expect(await exists(join(root, MANIFEST))).toBe(false);
	});
});

test("adoption rejects duplicate ids, escaping components and a config without a required check", async () => {
	await fixture(async (root) => {
		const path = join(root, "factory.adoption.json");
		const duplicate = config();
		duplicate.components.push({ id: "service", path: "other", owner: "builder" });
		await writeFile(path, json(duplicate));
		await expect(adoption(path)).rejects.toThrow("duplicate component/check id");
		const escaping = config();
		escaping.components = [{ id: "service", path: "../outside", owner: "builder" }];
		await writeFile(path, json(escaping));
		await expect(adoption(path)).rejects.toThrow("component path must stay");
		const optional = config();
		optional.checks = [{ id: "unit", argv: ["bun", "test"], required: false }];
		await writeFile(path, json(optional));
		await expect(adoption(path)).rejects.toThrow("at least one required check");
	});
});

test("ownership and path guards reject malformed manifests before any installation", async () => {
	expect(() => owned(null)).toThrow("invalid ownership manifest");
	expect(() => owned({ version: 1, files: [{ path: "unowned", sha256: "a".repeat(64) }] })).toThrow(
		"invalid ownership entry",
	);
	expect(() =>
		owned({ version: 1, files: [{ path: ".slopgate/guidance.md", sha256: "invalid" }] }),
	).toThrow("invalid ownership entry");
	await fixture(async (root) => {
		await expect(safePath(root, "../outside")).rejects.toThrow("unsafe relative path");
		await expect(safePath(root, "nested//file")).rejects.toThrow("unsafe relative path");
		expect(await exists(join(root, MANIFEST))).toBe(false);
	});
});
