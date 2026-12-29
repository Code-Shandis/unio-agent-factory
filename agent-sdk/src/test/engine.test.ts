import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { run } from "../engine.js";
import { check, evaluate } from "../evaluate.js";
import { redactText } from "../redact.js";
import { assertPublicUrl } from "../egress.js";
import { resolveSecret } from "../secrets.js";
import { createRuntime } from "../server.js";

const ORG = "11111111-1111-1111-1111-111111111111";
function project(script: object, extra: object = {}, files: Record<string, string> = {}) {
  const spec = {
    identity: { name: "root", description: "d", version: "1.0.0" },
    intelligence: { provider: "scripted", model: "test" }, tools: [], ...extra,
  };
  return { "agent.json": JSON.stringify(spec), "instructions/system.md": "Be useful.", "tests/script.json": JSON.stringify(script), ...files };
}
const member = (name: string) => ({ name, description: name, instructions: name, tools: [], delegatesTo: [] });
const results = (r: { trace: any[] }) => r.trace.filter((e) => e.type === "tool_result").map((e) => e.data);

test("runs a tool loop with builtin knowledge search", async () => {
  const files = project(
    { root: [{ toolCalls: [{ name: "knowledge_search", input: { query: "refund window" } }] }, { text: "30 days" }] },
    { tools: [{ name: "knowledge_search", kind: "builtin" }], knowledge: [{ name: "policy", path: "knowledge/p.md" }] },
    { "knowledge/p.md": "The refund window is 30 days." });
  const r = await run({ orgId: ORG, files, input: "refunds?" });
  assert.equal(r.status, "succeeded", r.error);
  assert.match(results(r)[0].output, /30 days/);
});

test("enforces the step limit", async () => {
  const call = { toolCalls: [{ name: "current_time" }] };
  const r = await run({ orgId: ORG, files: project({ root: [call, call, call] }, { tools: [{ name: "current_time", kind: "builtin" }], limits: { maxSteps: 2 } }), input: "x" });
  assert.equal(r.status, "failed");
  assert.match(r.error!, /Step limit/);
});

test("pauses for approval, then resumes and honours rejection", async () => {
  const files = project({ root: [{ toolCalls: [{ name: "current_time" }] }, { text: "done" }] }, { tools: [{ name: "current_time", kind: "builtin", approval: "always" }] });
  const paused = await run({ orgId: ORG, files, input: "x" });
  assert.equal(paused.status, "awaiting_approval");
  assert.equal(results(paused).length, 0);
  const resumed = await run({ orgId: ORG, files, input: "x", resume: paused.resume, approvals: { [paused.pendingApprovals[0].id]: false } });
  assert.equal(resumed.status, "succeeded");
  assert.match(results(resumed)[0].output, /rejected/);
});

test("delegates and bounds depth", async () => {
  const files = project(
    { root: [{ toolCalls: [{ name: "delegate", input: { member: "helper", task: "do it" } }] }, { text: "final" }], helper: [{ text: "helped" }] },
    { team: [member("helper")] });
  const r = await run({ orgId: ORG, files, input: "x" });
  assert.equal(results(r)[0].output, "helped");
  const blocked = await run({ orgId: ORG, files: project(JSON.parse(files["tests/script.json"]), { team: [member("helper")], limits: { maxDelegationDepth: 0 } }), input: "x" });
  assert.equal(results(blocked)[0].isError, true);
});

test("runs a workflow with conditions", async () => {
  const files = project(
    { a: [{ text: "PASS" }], b: [{ text: "shipped" }], c: [{ text: "fixed" }] },
    { team: ["a", "b", "c"].map(member), workflow: { steps: [
      { id: "one", agent: "a" },
      { id: "two", agent: "b", dependsOn: ["one"], when: { step: "one", contains: "PASS" } },
      { id: "three", agent: "c", dependsOn: ["one"], when: { step: "one", contains: "FAIL" } },
    ] } });
  const r = await run({ orgId: ORG, files, input: "x" });
  assert.equal(r.output, "shipped");
});

test("calls a real MCP server over Streamable HTTP and replays without it", async () => {
  process.env.UNIO_ALLOW_PRIVATE_MCP = "true";
  const http = createServer(async (req, res) => {
    const server = new McpServer({ name: "t", version: "1" });
    server.registerTool("add", { description: "adds", inputSchema: { a: z.number(), b: z.number() } },
      async ({ a, b }) => ({ content: [{ type: "text", text: String(a + b) }] }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  });
  await new Promise<void>((r) => http.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(http.address() as any).port}/mcp`;
  const files = project(
    { root: [{ toolCalls: [{ name: "add", input: { a: 2, b: 3 } }] }, { text: "5" }] },
    { tools: [{ name: "add", kind: "mcp", server: "math" }], mcpServers: [{ name: "math", url }] });
  const live = await run({ orgId: ORG, files, input: "x" });
  assert.equal(results(live)[0].output, "5", live.error);
  http.closeAllConnections();
  http.close();
  const replay = await run({ orgId: ORG, files, input: "x", recording: live.trace });
  assert.equal(replay.status, "succeeded", replay.error);
  assert.equal(results(replay)[0].output, "5");
  delete process.env.UNIO_ALLOW_PRIVATE_MCP;
});

test("redacts secrets, blocks private egress, isolates tenant secrets", async () => {
  assert.doesNotMatch(redactText(`key sk-ant-${"a".repeat(30)} password=hunter2222`), /sk-ant|hunter/);
  await assert.rejects(assertPublicUrl("http://169.254.169.254/latest"), /Blocked/);
  const env = { UNIO_SECRET_11111111111111111111111111111111_TOKEN: "abc" };
  assert.equal(await resolveSecret(ORG, "env:TOKEN", env), "abc");
  await assert.rejects(resolveSecret("22222222-2222-2222-2222-222222222222", "env:TOKEN", env));
});

test("evaluates cases", async () => {
  const report = await evaluate({ orgId: ORG, files: project({}) }, [
    { name: "ok", input: "hello", assertions: [{ type: "contains", value: "hello" }, { type: "tool_not_called", value: "x" }] },
    { name: "no", input: "hello", assertions: [{ type: "contains", value: "zzz" }] },
  ]);
  assert.equal(report.passedCount, 1);
  assert.equal(check({ type: "nonsense" }, report.results[0] as any).ok, false);
});

test("HTTP API requires the token and executes runs", async () => {
  const server = createRuntime("t".repeat(32));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  const body = JSON.stringify({ orgId: ORG, files: project({}), input: "hi" });
  assert.equal((await fetch(`${base}/v1/runs`, { method: "POST", body })).status, 401);
  const headers = { authorization: `Bearer ${"t".repeat(32)}` };
  const { id } = (await (await fetch(`${base}/v1/runs`, { method: "POST", body, headers })).json()) as any;
  let job: any;
  do { await new Promise((r) => setTimeout(r, 20)); job = await (await fetch(`${base}/v1/runs/${id}`, { headers })).json(); } while (job.status === "running");
  assert.equal(job.result.output, "SCRIPTED: hi");
  server.close();
});
