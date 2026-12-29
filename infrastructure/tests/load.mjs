// A small load test: concurrent reads and concurrent scripted agent runs (no model cost).
// Usage: node infrastructure/tests/load.mjs [origin]   Sizes: LOAD_READS, LOAD_RUNS, LOAD_CONCURRENCY.
import { call, organisation } from "./client.mjs";

const reads = Number(process.env.LOAD_READS ?? 500);
const runs = Number(process.env.LOAD_RUNS ?? 40);
const concurrency = Number(process.env.LOAD_CONCURRENCY ?? 20);

const { token } = await organisation("load");
const project = (await call("/projects", { method: "POST", token, body: { name: "load-target", description: "Load target." } })).body;
const file = (await call(`/projects/${project.id}/files`, { token })).body.find((f) => f.path === "agent.json");
const spec = JSON.parse(file.content);
spec.intelligence.provider = "scripted";
await call(`/projects/${project.id}/files`, { method: "PUT", token, body: { path: "agent.json", content: JSON.stringify(spec), revision: file.revision } });

async function pool(count, task) {
  const times = [];
  let next = 0, errors = 0;
  const started = performance.now();
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < count) {
      const i = next++;
      const t = performance.now();
      try { if (!(await task(i))) errors++; } catch { errors++; }
      times.push(performance.now() - t);
    }
  }));
  times.sort((a, b) => a - b);
  const at = (q) => Math.round(times[Math.min(times.length - 1, Math.floor(q * times.length))]);
  return { count, errors, perSecond: +(count / ((performance.now() - started) / 1000)).toFixed(1), p50: at(0.5), p95: at(0.95), max: at(1) };
}

const paths = ["/projects", `/projects/${project.id}`, `/projects/${project.id}/files`, `/projects/${project.id}/executions`];
const read = await pool(reads, async (i) => (await call(paths[i % paths.length], { token })).status === 200);
console.log("reads (ms)", read);

const run = await pool(runs, async (i) => {
  let e = (await call(`/projects/${project.id}/executions`, { method: "POST", token, body: { kind: "playground", input: `load ${i}` } })).body;
  for (let n = 0; n < 240 && ["queued", "running"].includes(e.status); n++) {
    await new Promise((r) => setTimeout(r, 250));
    e = (await call(`/executions/${e.id}`, { token })).body;
  }
  return e.status === "succeeded" && e.result.output === `SCRIPTED: load ${i}`;
});
console.log("agent runs end to end (ms)", run);

const ok = read.errors === 0 && run.errors === 0;
console.log(ok ? "No errors." : "Errors occurred.");
process.exitCode = ok ? 0 : 1;
