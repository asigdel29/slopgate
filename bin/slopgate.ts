#!/usr/bin/env bun
// slopgate: measure structural erosion and verbosity, and gate CI on them.
// This entrypoint only dispatches. Errors exit 2; gate failures exit 1.

import { runGate } from "../src/cli.ts";
import { runInit } from "../src/init.ts";
import { runFactory } from "../src/factory.ts";

const args = process.argv.slice(2);
const [command, ...rest] = args;
try {
  if (command === "init") await runInit(rest);
  else if (command === "factory") process.exitCode = await runFactory(rest);
  else process.exitCode = await runGate(args);
} catch (err) {
  console.error(`slopgate: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 2;
}
