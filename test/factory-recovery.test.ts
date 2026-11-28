// Interrupted states are simulated locally. All content is invented fixture data.
import { expect, test } from "bun:test";
import { link, mkdir, mkdtemp, rm, symlink, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { digest, json, JOURNAL, MANIFEST } from "../src/factory-plan.ts";
import { doctor, rollback } from "../src/factory-install.ts";

async function interrupted(run: (root: string, stage: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "slopgate-recovery-"));
  const stage = join(root, ".slopgate/stage-fixture");
  try {
    await mkdir(stage, { recursive: true });
    const content = "invented fixture guidance\n";
    const manifest = { version: 1, files: [{ path: ".slopgate/guidance.md", sha256: digest(content) }] };
    await writeFile(join(stage, "0"), content);
    await writeFile(join(stage, "manifest"), json(manifest));
    await writeFile(join(root, JOURNAL), json({ version: 1, stage: "stage-fixture", manifest }));
    await run(root, stage);
  } finally { await rm(root, { recursive: true, force: true }); }
}

test("approved recovery removes partial hard links and preserves unowned files", async () => interrupted(async (root, stage) => {
  await link(join(stage, "0"), join(root, ".slopgate/guidance.md"));
  await writeFile(join(root, "fixture-unowned.txt"), "keep fixture");
  expect(await doctor(root)).toContain("interrupted transaction; approve rollback");
  await rollback(root);
  expect(await Bun.file(join(root, JOURNAL)).exists()).toBe(false);
  expect(await Bun.file(join(root, ".slopgate/guidance.md")).exists()).toBe(false);
  expect(await readFile(join(root, "fixture-unowned.txt"), "utf8")).toBe("keep fixture");
}));

test("recovery also handles an installed manifest before journal cleanup", async () => interrupted(async (root, stage) => {
  await link(join(stage, "0"), join(root, ".slopgate/guidance.md"));
  await link(join(stage, "manifest"), join(root, MANIFEST));
  await rollback(root);
  expect(await Bun.file(join(root, MANIFEST)).exists()).toBe(false);
}));

test("an unrelated identical file is never deleted by journal recovery", async () => interrupted(async (root) => {
  const path = join(root, ".slopgate/guidance.md");
  await writeFile(path, "invented fixture guidance\n");
  await expect(rollback(root)).rejects.toThrow("recovery conflict");
  expect(await Bun.file(join(root, JOURNAL)).exists()).toBe(true);
  expect(await readFile(path, "utf8")).toBe("invented fixture guidance\n");
}));

test("edits to a published hard link preserve the recovery journal", async () => interrupted(async (root, stage) => {
  const path = join(root, ".slopgate/guidance.md");
  await link(join(stage, "0"), path);
  await writeFile(path, "edited fixture");
  await expect(rollback(root)).rejects.toThrow("recovery conflict");
  expect(await Bun.file(join(root, JOURNAL)).exists()).toBe(true);
  expect(await readFile(path, "utf8")).toBe("edited fixture");
}));

test("rollback rejects a symlink ownership manifest without reading its target", async () => {
  const root = await mkdtemp(join(tmpdir(), "slopgate-symlink-"));
  try {
    await mkdir(join(root, ".slopgate"));
    const fixture = join(root, "fixture-unowned.json");
    await writeFile(fixture, "not json; must not be read");
    await symlink(fixture, join(root, MANIFEST));
    await expect(rollback(root)).rejects.toThrow("regular file");
    expect(await readFile(fixture, "utf8")).toBe("not json; must not be read");
  } finally { await rm(root, { recursive: true, force: true }); }
});
