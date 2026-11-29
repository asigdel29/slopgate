// Read-only discovery and create-only planning. Never executes target commands.
import { createHash } from "node:crypto";
import { lstat, readFile, realpath } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { PACKAGE_DIR, isRecord } from "./config.ts";
import { document, readJson } from "./factory-schema.ts";

export type Adoption = {
	version: 1;
	sourcePin: string;
	mode: "report-only" | "enforce";
	stack: string[];
	components: { id: string; path: string; owner: string }[];
	checks: { id: string; argv: string[]; required: boolean }[];
	adapters: ("claude" | "codex" | "copilot")[];
	tracker: "none" | "github" | "linear";
	approvals: { install: true; externalWrites: true; deployment: true; humanDecision: true };
	autoMerge: false;
};
export type BundleFile = { path: string; content: string };
export type OwnedFile = { path: string; sha256: string };
export type Manifest = { version: 1; files: OwnedFile[] };
export const MANIFEST = ".slopgate/manifest.json";
export const JOURNAL = ".slopgate/transaction.json";
const COMMON = [
	"guidance.md",
	"capabilities.json",
	"schemas/adoption.v1.schema.json",
	"schemas/task.v1.schema.json",
	"schemas/evidence.v1.schema.json",
];
const ADAPTER_PATHS = {
	claude: ".claude/rules/slopgate-factory.md",
	codex: ".agents/slopgate-factory.md",
	copilot: ".github/instructions/slopgate-factory.instructions.md",
};
const ALLOWED = new Set([
	...COMMON.map((path) => `.slopgate/${path}`),
	...Object.values(ADAPTER_PATHS),
	".slopgate/adoption.json",
	".slopgate/issue-tracker.md",
]);
export const digest = (text: string): string => createHash("sha256").update(text).digest("hex");
export const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

export async function exists(path: string): Promise<boolean> {
	try {
		await lstat(path);
		return true;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
		throw error;
	}
}

// Reject symlink parents and never unlink to overwrite.
export async function safePath(root: string, path: string): Promise<string> {
	if (
		path.startsWith("/") ||
		path.includes("\\") ||
		path.split("/").some((part) => part === ".." || !part)
	)
		throw new Error("unsafe relative path");
	const destination = resolve(root, path);
	if (relative(root, destination).startsWith("..")) throw new Error("path escapes target");
	let parent = dirname(destination);
	while (parent !== root) {
		if (await exists(parent)) {
			const stat = await lstat(parent);
			if (!stat.isDirectory() || stat.isSymbolicLink()) {
				throw new Error(`unsafe parent: ${parent}`);
			}
		}
		parent = dirname(parent);
	}
	return destination;
}

export async function fingerprint(root: string, path: string): Promise<string | null> {
	const full = await safePath(root, path);
	if (!(await exists(full))) return null;
	const stat = await lstat(full);
	if (!stat.isFile() || stat.size > 1024 * 1024) return "not-a-small-regular-file";
	return digest(await readFile(full, "utf8"));
}

function ownershipEntry(value: unknown): OwnedFile {
	if (!isRecord(value) || typeof value.path !== "string" || !ALLOWED.has(value.path)) {
		throw new Error("invalid ownership entry");
	}
	if (typeof value.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(value.sha256)) {
		throw new Error("invalid ownership entry");
	}
	return value as OwnedFile;
}

export function owned(value: unknown): Manifest {
	if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.files)) {
		throw new Error("invalid ownership manifest");
	}
	const paths = new Set<string>();
	for (const valueEntry of value.files) {
		const entry = ownershipEntry(valueEntry);
		if (paths.has(entry.path)) throw new Error("invalid ownership entry");
		paths.add(entry.path);
	}
	return value as Manifest;
}

export async function adoption(path: string): Promise<Adoption> {
	const config = await document<Adoption>("adoption", path);
	for (const entries of [config.components, config.checks]) {
		if (new Set(entries.map((entry) => entry.id)).size !== entries.length) {
			throw new Error("duplicate component/check id");
		}
	}
	for (const component of config.components) {
		if (
			component.path.startsWith("/") ||
			component.path.includes("\\") ||
			component.path.split("/").includes("..")
		)
			throw new Error("component path must stay in repository");
	}
	if (!config.checks.some((check) => check.required)) {
		throw new Error("at least one required check is needed");
	}
	return config;
}

export async function bundle(config: Adoption): Promise<BundleFile[]> {
	const pairs = COMMON.map((path) => [`factory/${path}`, `.slopgate/${path}`]);
	for (const adapter of config.adapters) {
		pairs.push([`factory/adapters/${adapter}.md`, ADAPTER_PATHS[adapter]]);
	}
	if (config.tracker !== "none") {
		pairs.push([`factory/adapters/${config.tracker}.md`, ".slopgate/issue-tracker.md"]);
	}
	const files: BundleFile[] = [];
	for (const [from, to] of pairs) {
		if (!from || !to) throw new Error("invalid package mapping");
		const source = join(PACKAGE_DIR, from);
		if (!(await lstat(source)).isFile()) throw new Error(`missing package asset: ${from}`);
		files.push({ path: to, content: await readFile(source, "utf8") });
	}
	files.push({ path: ".slopgate/adoption.json", content: json(config) });
	return files.toSorted((a, b) => a.path.localeCompare(b.path));
}

async function discover(root: string): Promise<Record<string, unknown>> {
	const observations: Record<string, unknown> = {};
	const packagePath = await safePath(root, "package.json");
	if (await exists(packagePath)) {
		const pkg = await readJson(packagePath);
		observations.scripts = isRecord(pkg) && isRecord(pkg.scripts) ? pkg.scripts : {};
	}
	for (const marker of [
		"bun.lock",
		"package-lock.json",
		"pnpm-lock.yaml",
		"Cargo.toml",
		"Package.swift",
		"build.gradle.kts",
	])
		observations[marker] = await exists(join(root, marker));
	return observations;
}

async function plannedFiles(root: string, config: Adoption, manifest: Manifest) {
	const files = [];
	for (const file of await bundle(config)) {
		const before = await fingerprint(root, file.path);
		const sha256 = digest(file.content);
		const entry = manifest.files.find((item) => item.path === file.path);
		const state =
			before === null && !entry
				? "create"
				: before === sha256 && entry?.sha256 === sha256
					? "unchanged"
					: "conflict";
		files.push({ path: file.path, sha256, before, state });
	}
	for (const entry of manifest.files) {
		if (!files.some((file) => file.path === entry.path)) {
			throw new Error("adapter removal/upgrade requires rollback before replanning");
		}
	}
	return files;
}

export async function plan(target: string, config: Adoption) {
	const root = await realpath(target);
	if (!(await lstat(root)).isDirectory() || root === (await realpath(PACKAGE_DIR))) {
		throw new Error("target must be another existing repository directory");
	}
	const manifestPath = await safePath(root, MANIFEST);
	const manifest = (await exists(manifestPath))
		? owned(await readJson(manifestPath))
		: { version: 1 as const, files: [] };
	return {
		version: 1,
		root,
		configSha256: digest(json(config)),
		sourcePin: config.sourcePin,
		mode: config.mode,
		observations: await discover(root),
		commands: config.checks,
		files: await plannedFiles(root, config, manifest),
		interrupted: await exists(await safePath(root, JOURNAL)),
		manifestSha256: await fingerprint(root, MANIFEST),
	};
}
