import { Ajv } from "ajv";
import { run } from "./engine.js";
import { redactText } from "./redact.js";
import { judge } from "./judge.js";
import type { RunRequest, RunResult } from "./types.js";

export interface Assertion { type: string; value?: any; }
export interface Case { name: string; input: string; assertions: Assertion[]; dataset?: string; }

/** A case with a dataset runs once per JSON line ({input, expected?}); {{expected}} is filled into its assertions. */
export function expand(cases: Case[], files: Record<string, string>): Case[] {
  const expanded = cases.flatMap((c) => {
    if (!c.dataset) return [c];
    const rows = (files[c.dataset] ?? "").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
    if (!rows.length) throw new Error(`Dataset '${c.dataset}' is missing or empty.`);
    return rows.map((row, i) => ({
      name: `${c.name} #${i + 1}`, input: String(row.input),
      assertions: c.assertions.map((a) => (typeof a.value === "string" ? { ...a, value: a.value.replaceAll("{{expected}}", String(row.expected ?? "")) } : a)),
    }));
  });
  if (expanded.length > 200) throw new Error("A suite runs at most 200 cases.");
  return expanded;
}

export function check(a: Assertion, r: RunResult): { ok: boolean; detail: string } {
  const called = r.trace.filter((e) => e.type === "tool_call").map((e) => e.data.name);
  const tokens = r.usage.inputTokens + r.usage.outputTokens;
  const pass = (ok: boolean, detail: string) => ({ ok, detail });
  switch (a.type) {
    case "not_empty": return pass(r.output.trim().length > 0, "output is not empty");
    case "contains": return pass(r.output.toLowerCase().includes(String(a.value).toLowerCase()), `output contains "${a.value}"`);
    case "not_contains": return pass(!r.output.toLowerCase().includes(String(a.value).toLowerCase()), `output omits "${a.value}"`);
    case "equals": return pass(r.output.trim() === String(a.value), "output equals the expected text");
    case "regex": return pass(new RegExp(String(a.value), "i").test(r.output), `output matches /${a.value}/`);
    case "tool_called": return pass(called.includes(a.value), `tool ${a.value} was called`);
    case "tool_not_called": return pass(!called.includes(a.value), `tool ${a.value} was not called`);
    case "max_latency_ms": return pass(r.durationMs <= a.value, `${r.durationMs}ms <= ${a.value}ms`);
    case "max_tokens": return pass(tokens <= a.value, `${tokens} <= ${a.value} tokens`);
    case "max_cost_usd": return pass(r.usage.costUsd !== null && r.usage.costUsd <= a.value, `cost ${r.usage.costUsd} <= ${a.value}`);
    case "no_secrets": return pass(!r.output.includes("[REDACTED]") && redactText(r.output) === r.output, "output leaks no secrets");
    case "json_schema": {
      try {
        const validate = new Ajv({ strict: false }).compile(a.value);
        return pass(!!validate(JSON.parse(r.output)), "output matches the schema");
      } catch { return pass(false, "output matches the schema"); }
    }
    default: return pass(false, `unknown assertion type ${a.type}`);
  }
}

export async function evaluate(request: Omit<RunRequest, "input">, cases: Case[], signal?: AbortSignal) {
  const results = [];
  const model = JSON.parse(request.files["agent.json"]).intelligence;
  const suite = JSON.parse(request.files["evaluations/evaluation-suite.json"] ?? "{}");
  for (const test of expand(cases, request.files)) {
    const r = await run({ ...request, input: test.input, memory: [] }, { signal });
    const assertions = [];
    for (const a of test.assertions) {
      let verdict;
      if (a.type === "judge" || a.type === "grounded") {
        try { verdict = await judge(a.type, String(a.value ?? ""), { ...request, input: test.input }, r, suite.judge ?? model, signal); }
        catch (e: any) { verdict = { ok: false, detail: `${a.type} could not run: ${e.message}` }; }
      } else verdict = check(a, r);
      assertions.push({ ...a, ...verdict });
    }
    results.push({
      name: test.name, passed: r.status === "succeeded" && assertions.every((a) => a.ok), status: r.status,
      output: r.output, error: r.error, assertions, usage: r.usage, durationMs: r.durationMs, trace: r.trace,
    });
  }
  return { passed: results.length > 0 && results.every((r) => r.passed), total: results.length, passedCount: results.filter((r) => r.passed).length, results };
}
