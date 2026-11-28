// Create-only staged installation. Journal recovery compares hard-link identity,
// not merely content, so an unrelated concurrently created file is not removed.
import { link, lstat, mkdir, mkdtemp, realpath, rm, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { isRecord } from "./config.ts";
import { readJson } from "./factory-schema.ts";
import { bundle, digest, exists, fingerprint, json, JOURNAL, MANIFEST, owned, plan, safePath } from "./factory-plan.ts";
import type { Adoption, Manifest } from "./factory-plan.ts";

async function sameLink(left: string, right: string): Promise<boolean> {
  if (!(await exists(left)) || !(await exists(right))) return false;
  const [a, b] = await Promise.all([lstat(left), lstat(right)]);
  return a.isFile() && b.isFile() && a.ino === b.ino && a.dev === b.dev;
}

async function recover(root: string): Promise<void> {
  const journalPath = await safePath(root, JOURNAL);
  const value = await readJson(journalPath);
  if (!isRecord(value) || value.version !== 1 || typeof value.stage !== "string" || !/^stage-[A-Za-z0-9]+$/.test(value.stage)) throw new Error("invalid recovery journal");
  const manifest = owned(value.manifest);
  const stage = await safePath(root, `.slopgate/${value.stage}`);
  if (!(await lstat(stage)).isDirectory() || (await lstat(stage)).isSymbolicLink()) throw new Error("unsafe recovery stage");
  const pairs = manifest.files.map((file, index) => ({ path: file.path, source: join(stage, String(index)), sha256: file.sha256 }));
  pairs.push({ path: MANIFEST, source: join(stage, "manifest"), sha256: digest(json(manifest)) });
  const removals = [];
  for (const item of pairs) {
    const destination = await safePath(root, item.path);
    if (!(await exists(destination))) continue;
    // Pre-existing manifest is not part of this transaction.
    if (item.path === MANIFEST && !(await sameLink(destination, item.source))) continue;
    if (!(await sameLink(destination, item.source)) || await fingerprint(root, item.path) !== item.sha256) throw new Error(`recovery conflict: ${item.path}; preserve edits and resolve manually`);
    removals.push(destination);
  }
  for (const destination of removals.reverse()) await unlink(destination);
  await unlink(journalPath);
  await rm(stage, { recursive: true });
}

export async function install(root: string, config: Adoption, approved: unknown): Promise<void> {
  const current = await plan(root, config);
  if (json(current) !== json(approved)) throw new Error("stale or mismatched adoption plan; regenerate and review");
  if (current.interrupted) throw new Error("interrupted transaction; approved rollback required");
  if (current.files.some((file) => file.state === "conflict")) throw new Error("installation conflicts; no writes performed");
  const additions = current.files.filter((file) => file.state === "create");
  if (additions.length === 0) return;
  // v1 has no upgrades. This also keeps recovery journals limited to newly owned files.
  if (current.manifestSha256 !== null) throw new Error("changing an installation requires rollback first");
  const metadata = await safePath(current.root, ".slopgate/manifest.json");
  await mkdir(dirname(metadata), { recursive: true });
  const stage = await mkdtemp(join(dirname(metadata), "stage-"));
  let journalCreated = false;
  const manifest: Manifest = { version: 1, files: additions.map(({ path, sha256 }) => ({ path, sha256 })) };
  try {
    const contents = await bundle(config);
    for (const [index, file] of additions.entries()) {
      const content = contents.find((item) => item.path === file.path)?.content;
      if (content === undefined || digest(content) !== file.sha256) throw new Error("package assets changed during planning");
      await writeFile(join(stage, String(index)), content, { flag: "wx" });
    }
    await writeFile(join(stage, "manifest"), json(manifest), { flag: "wx" });
    // Recheck immediately before publishing. O_EXCL links also prevent clobber.
    if (json(await plan(current.root, config)) !== json(current)) throw new Error("target changed while staging");
    await writeFile(await safePath(current.root, JOURNAL), json({ version: 1, stage: basename(stage), manifest }), { flag: "wx" });
    journalCreated = true;
    for (const [index, file] of additions.entries()) {
      const destination = await safePath(current.root, file.path);
      await mkdir(dirname(destination), { recursive: true });
      await link(join(stage, String(index)), destination);
    }
    await link(join(stage, "manifest"), await safePath(current.root, MANIFEST));
  } catch (error) {
    if (journalCreated) {
      try { await recover(current.root); } catch (recovery) { throw new AggregateError([error, recovery], "installation failed; recovery journal retained"); }
    } else await rm(stage, { recursive: true });
    throw error;
  }
  // Commit point: the manifest is visible. Cleanup failure leaves a recoverable journal.
  await unlink(await safePath(current.root, JOURNAL));
  await rm(stage, { recursive: true });
}

export async function doctor(target: string): Promise<string[]> {
  const root = await realpath(target);
  const problems = [];
  if (await exists(await safePath(root, JOURNAL))) problems.push("interrupted transaction; approve rollback");
  const manifestPath = await safePath(root, MANIFEST);
  if (!(await exists(manifestPath))) return [...problems, "no factory ownership manifest"];
  const manifest = owned(await readJson(manifestPath));
  if (manifest.files.length === 0) problems.push("empty ownership manifest");
  for (const file of manifest.files) if (await fingerprint(root, file.path) !== file.sha256) problems.push(`drift: ${file.path}`);
  return problems;
}

export async function rollback(target: string): Promise<void> {
  const root = await realpath(target);
  if (await exists(await safePath(root, JOURNAL))) { await recover(root); return; }
  const path = await safePath(root, MANIFEST);
  if (!(await exists(path))) return;
  // Check file type before reading bytes; a symlink must never be followed.
  const manifest = owned(await readJson(path));
  const original = await fingerprint(root, MANIFEST);
  for (const file of manifest.files) if (await fingerprint(root, file.path) !== file.sha256) throw new Error(`rollback conflict: ${file.path}; no files removed`);
  if (await fingerprint(root, MANIFEST) !== original) throw new Error("ownership changed during rollback");
  for (const file of manifest.files.toReversed()) await unlink(await safePath(root, file.path));
  await unlink(path);
  // Leave directories and all unowned files alone.
}
