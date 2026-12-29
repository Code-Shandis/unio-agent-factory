import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { run } from "../engine.js";
import { evaluate } from "../evaluate.js";
import { createSandbox, execute } from "../sandbox.js";
import { resolveSecret } from "../secrets.js";
import { stdioCommand } from "../mcp.js";
import { hashVector } from "../embeddings.js";

const ORG = "00000000-0000-0000-0000-000000000001";
const listen = (server: Server) =>
  new Promise<string>((resolve) => server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as any).port}`)));
const close = (server: Server) => { server.closeAllConnections(); server.close(); };

function project(spec: object, script: object, extra: Record<string, string> = {}) {
  return {
    "agent.json": JSON.stringify({ identity: { name: "lead", description: "d", version: "1.0.0" }, intelligence: { provider: "scripted", model: "x" }, ...spec }),
    "instructions/system.md": "Help.", "tests/script.json": JSON.stringify(script), ...extra,
  };
}
const clock = { tools: [{ name: "current_time", kind: "builtin" }] };
const callClock = { toolCalls: [{ name: "current_time" }] };
const model = (more: object) => ({ intelligence: { provider: "scripted", model: "x", ...more } });

test("a tool breakpoint pauses before the call and continues on resume", async () => {
  const files = project(clock, { lead: [callClock, { text: "done" }] });
  const first = await run({ orgId: ORG, files, input: "go", breakpoints: ["current_time"] });
  assert.equal(first.status, "paused");
  assert.equal(first.trace.some((e) => e.type === "tool_result"), false);
  const second = await run({ orgId: ORG, files, input: "go", breakpoints: ["current_time"], resume: first.resume, approvals: { [first.pendingApprovals[0].id]: true } });
  assert.equal(second.output, "done");
});

test("pause stops before the next model request and model breakpoints step", async () => {
  const files = project(clock, { lead: [callClock, { text: "done" }] });
  const paused = await run({ orgId: ORG, files, input: "go" }, { shouldPause: () => true });
  assert.equal(paused.status, "paused");
  const resumed = await run({ orgId: ORG, files, input: "go", resume: paused.resume, approvals: { [paused.pendingApprovals[0].id]: true } });
  assert.equal(resumed.output, "done");

  const one = await run({ orgId: ORG, files, input: "go", breakpoints: ["model"] });
  const two = await run({ orgId: ORG, files, input: "go", breakpoints: ["model"], resume: one.resume, approvals: { [one.pendingApprovals[0].id]: true } });
  assert.equal(two.pendingApprovals[0].id, "model:2");
});

test("planning, reflection and summarisation add their own model calls", async () => {
  const planned = await run({ orgId: ORG, input: "go", files: project(model({ strategy: "plan_execute" }), { "lead#plan": [{ text: "1. answer" }], lead: [{ text: "done" }] }) });
  assert.ok(planned.trace.some((e) => e.type === "plan"));
  const reflected = await run({ orgId: ORG, input: "go", files: project(model({ strategy: "reflect" }), { "lead#critique": [{ text: "Be precise." }], lead: [{ text: "draft" }, { text: "better" }] }) });
  assert.equal(reflected.output, "better");
  const summarised = await run({ orgId: ORG, input: "go", files: project({ ...clock, ...model({ summarizeAfterTokens: 1 }) }, { "lead#summary": [{ text: "asked the time" }], lead: [callClock, { text: "done" }] }) });
  assert.ok(summarised.trace.some((e) => e.type === "context_summarised"));
  assert.equal(summarised.status, "succeeded");
});

test("team members share a board and send each other messages", async () => {
  const names = ["board_write", "board_read", "send_message", "read_messages"];
  const files = project({
    tools: names.map((name) => ({ name, kind: "builtin" })),
    team: [{ name: "helper", description: "d", instructions: "i", tools: names }],
  }, {
    lead: [
      { toolCalls: [{ name: "board_write", input: { key: "goal", value: "ship" } }, { name: "send_message", input: { to: "helper", text: "hello" } }] },
      { toolCalls: [{ name: "delegate", input: { member: "helper", task: "check" } }] }, { text: "done" },
    ],
    helper: [{ toolCalls: [{ name: "board_read" }, { name: "read_messages" }] }, { text: "ok" }],
  });
  const result = await run({ orgId: ORG, files, input: "go" });
  const outputs = result.trace.filter((e) => e.type === "tool_result" && e.agent === "helper").map((e) => e.data.output).join(" ");
  assert.match(outputs, /ship/);
  assert.match(outputs, /From lead: hello/);
});

test("custom code runs in the sandbox without host access", async (t) => {
  assert.equal((await execute("module.exports = (i) => i.a + i.b", { a: 2, b: 3 }, 8000)).output, "5");
  assert.match((await execute("module.exports = () => process.env", {}, 8000)).error!, /process is not defined/);
  assert.ok((await execute("module.exports = () => this.constructor.constructor('return process')()", {}, 8000)).error);
  assert.ok((await execute("module.exports = () => { for (;;) {} }", {}, 3000)).error);

  const server = createSandbox();
  process.env.SANDBOX_URL = await listen(server);
  t.after(() => { close(server); delete process.env.SANDBOX_URL; });
  const files = project({ tools: [{ name: "add", kind: "code", source: "tools/add.js" }] },
    { lead: [{ toolCalls: [{ name: "add", input: { a: 1, b: 1 } }] }, { text: "done" }] }, { "tools/add.js": "module.exports = (i) => i.a + i.b" });
  const result = await run({ orgId: ORG, files, input: "go" });
  assert.equal(result.trace.find((e) => e.type === "tool_result")!.data.output, "2");
});

test("knowledge search also asks the Factory", async (t) => {
  const server = createServer((req, res) => res.end(JSON.stringify({ hits: [{ source: "indexed", text: `auth=${req.headers.authorization}` }] })));
  const url = await listen(server);
  t.after(() => close(server));
  const files = project({ tools: [{ name: "knowledge_search", kind: "builtin" }] }, { lead: [{ toolCalls: [{ name: "knowledge_search", input: { query: "anything" } }] }, { text: "done" }] });
  const result = await run({ orgId: ORG, files, input: "go", knowledge: { url, token: "k-token" } });
  assert.match(result.trace.find((e) => e.type === "tool_result")!.data.output, /indexed/);
});

test("judge assertions and datasets", async () => {
  const files = project({}, { lead: [{ text: "Paris" }], _judge: [{ text: '{"pass":true,"reason":"fine"}' }] },
    { "evaluations/datasets/c.jsonl": '{"input":"France?","expected":"Paris"}\n{"input":"Spain?","expected":"Madrid"}\n' });
  const out = await evaluate({ orgId: ORG, files }, [{ name: "capital", input: "", dataset: "evaluations/datasets/c.jsonl", assertions: [{ type: "contains", value: "{{expected}}" }, { type: "judge", value: "names a city" }, { type: "grounded" }] }]);
  assert.equal(out.total, 2);
  assert.equal(out.passedCount, 1);
});

test("secrets come from the environment or Vault, per organisation; STDIO commands are allow-listed", async (t) => {
  assert.equal(await resolveSecret(ORG, "env:T", { [`UNIO_SECRET_${ORG.replace(/-/g, "")}_T`.toUpperCase()]: "v" }), "v");
  const server = createServer((req, res) => res.end(JSON.stringify({ data: { data: { value: req.url } } })));
  const url = await listen(server);
  t.after(() => close(server));
  assert.equal(await resolveSecret(ORG, "vault:T", { VAULT_ADDR: url, VAULT_TOKEN: "t" }), `/v1/secret/data/unio/${ORG}/T`);
  assert.throws(() => stdioCommand("rm", { UNIO_STDIO_SERVERS: "{}" }));
  assert.throws(() => stdioCommand("toString", { UNIO_STDIO_SERVERS: "{}" }));
  const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
  const v = hashVector("release policy");
  assert.ok(dot(v, hashVector("the release policies")) > dot(v, hashVector("banana bread")));
});
