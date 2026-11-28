// Validate attestations, not a substitute for running tests or verifying artifacts.
import { document } from "./factory-schema.ts";
import { digest, json } from "./factory-plan.ts";
import type { Adoption } from "./factory-plan.ts";

type Task = {
  version: 1; masterId: string; taskId: string; headSha: string;
  tasks: { id: string; parentId: string; owner: string; taggedOwner: string; dependsOn: string[]; status: "pending" | "claimed" | "complete" }[];
  claim: { owner: string; branch: string; sandbox: { isolated: true; network: "deny" | "approved"; secrets: "none" | "approved"; resourceLimit: string } };
};
type Evidence = {
  version: 1; taskId: string; owner: string; headSha: string; configSha256: string;
  checks: { id: string; status: "pass" | "fail" | "skipped" | "na"; sha: string; artifact: string }[];
  review: { sha: string; status: "approved" | "changes-requested"; human: boolean; artifact: string };
  duplicatePrCheck: { sha: string; status: "clear" | "reuse"; artifact: string };
  benchmark: { onboardingSeconds: number | null; ciSeconds: number | null; reviewRounds: number | null; escapedDefects: number | null; costPerAcceptedChange: number | null; currency: string };
};

function dagProblems(task: Task): string[] {
  const nodes = new Map(task.tasks.map((node) => [node.id, node]));
  const problems: string[] = [];
  if (nodes.size !== task.tasks.length || nodes.has(task.masterId)) problems.push("duplicate task/master id");
  for (const node of task.tasks) {
    if (node.parentId !== task.masterId) problems.push(`wrong master: ${node.id}`);
    if (node.taggedOwner && node.taggedOwner !== node.owner) problems.push(`tagged owner reassigned: ${node.id}`);
    for (const dependency of node.dependsOn) if (!nodes.has(dependency)) problems.push(`missing dependency: ${dependency}`);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visiting.has(id)) { problems.push(`dependency cycle: ${id}`); return; }
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of nodes.get(id)?.dependsOn ?? []) visit(dependency);
    visiting.delete(id); visited.add(id);
  };
  for (const node of task.tasks) visit(node.id);
  const claimed = nodes.get(task.taskId);
  if (!claimed || claimed.status !== "claimed" || claimed.owner !== task.claim.owner) problems.push("invalid task claim");
  for (const dependency of claimed?.dependsOn ?? []) if (nodes.get(dependency)?.status !== "complete") problems.push(`dependency incomplete: ${dependency}`);
  return problems;
}

export async function check(config: Adoption, taskPath: string, evidencePath: string, sha: string) {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error("--sha must be the exact expected 40-character commit SHA");
  const task = await document<Task>("task", taskPath);
  const evidence = await document<Evidence>("evidence", evidencePath);
  const failures = dagProblems(task);
  if (task.headSha !== sha || evidence.headSha !== sha) failures.push("stale task/evidence SHA");
  if (evidence.configSha256 !== digest(json(config))) failures.push("evidence uses another adoption config");
  if (evidence.taskId !== task.taskId || evidence.owner !== task.claim.owner) failures.push("evidence task/owner mismatch");
  const checks = new Map(evidence.checks.map((item) => [item.id, item]));
  if (checks.size !== evidence.checks.length) failures.push("duplicate check evidence");
  for (const item of evidence.checks) {
    if (!config.checks.some((expected) => expected.id === item.id)) failures.push(`unknown check: ${item.id}`);
    if (item.sha !== sha || item.status === "fail") failures.push(`failed/stale check: ${item.id}`);
  }
  for (const required of config.checks.filter((item) => item.required)) if (checks.get(required.id)?.status !== "pass") failures.push(`required check not passed: ${required.id}`);
  if (evidence.review.sha !== sha || !evidence.review.human || evidence.review.status !== "approved") failures.push("human review missing, stale or not approved");
  if (evidence.duplicatePrCheck.sha !== sha || evidence.duplicatePrCheck.status !== "clear") failures.push("duplicate PR check stale or existing work must be reused");
  return { version: 1, verdict: failures.length ? "NO-GO" : "GO", mode: config.mode, headSha: sha, failures, benchmark: evidence.benchmark, humanDecisionRequired: true, autoMerge: false };
}
