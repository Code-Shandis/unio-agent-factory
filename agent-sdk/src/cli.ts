#!/usr/bin/env node
// Standalone runtime: unio-agent run <project-dir> "prompt"  |  unio-agent test <project-dir>
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { run } from "./engine.js";
import { evaluate } from "./evaluate.js";

export function loadProject(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  const walk = (current: string) => {
    for (const name of readdirSync(current)) {
      if (name === "node_modules" || name === ".git" || name === ".env") continue;
      const path = join(current, name);
      if (statSync(path).isDirectory()) walk(path);
      else files[relative(dir, path).replaceAll("\\", "/")] = readFileSync(path, "utf8");
    }
  };
  walk(dir);
  return files;
}

const [command, dir, input] = process.argv.slice(2);
if (command === "run" && dir && input) {
  const result = await run({ orgId: "00000000-0000-0000-0000-000000000000", files: loadProject(dir), input });
  console.log(result.output || result.error || result.status);
  process.exitCode = result.status === "succeeded" ? 0 : 1;
} else if (command === "test" && dir) {
  const files = loadProject(dir);
  const report = await evaluate({ orgId: "00000000-0000-0000-0000-000000000000", files }, JSON.parse(files["evaluations/evaluation-suite.json"]).cases);
  for (const r of report.results) console.log(`${r.passed ? "PASS" : "FAIL"} ${r.name}${r.error ? ` - ${r.error}` : ""}`);
  process.exitCode = report.passed ? 0 : 1;
} else {
  console.error('Usage: unio-agent run <project-dir> "prompt" | unio-agent test <project-dir>');
  process.exitCode = 2;
}
