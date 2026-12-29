import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { run } from "./engine.js";
import { evaluate } from "./evaluate.js";
import { connectMcp } from "./mcp.js";
import { embed } from "./embeddings.js";
import { runTracer, startTelemetry } from "./telemetry.js";

type Job = { status: string; trace: unknown[]; result?: unknown; abort: AbortController; pause?: boolean; finishedAt?: number };

export function createRuntime(token: string) {
  const jobs = new Map<string, Job>();
  const counters = { runs: 0, failed: 0 };
  const authorised = (req: IncomingMessage) => {
    const given = Buffer.from(req.headers.authorization ?? "");
    const wanted = Buffer.from(`Bearer ${token}`);
    return given.length === wanted.length && timingSafeEqual(given, wanted);
  };
  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const read = async (req: IncomingMessage) => {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      if ((size += chunk.length) > 10_000_000) throw new Error("Request too large.");
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  };
  const start = (work: (job: Job) => Promise<object>) => {
    const id = randomUUID();
    const job: Job = { status: "running", trace: [], abort: new AbortController() };
    jobs.set(id, job);
    counters.runs++;
    work(job)
      .then((result: any) => { job.result = result; job.status = result.status ?? "succeeded"; })
      .catch((e) => { job.status = "failed"; job.result = { status: "failed", error: String(e.message ?? e) }; })
      .finally(() => {
        if (job.status === "failed") counters.failed++;
        job.finishedAt = Date.now();
      });
    return id;
  };
  setInterval(() => {
    for (const [id, job] of jobs) if (job.finishedAt && Date.now() - job.finishedAt > 600_000) jobs.delete(id);
  }, 60_000).unref();

  return createServer(async (req, res) => {
    try {
      const path = (req.url ?? "/").split("?")[0];
      if (path === "/health/live") return send(res, 200, { status: "ok" });
      if (path === "/metrics") {
        res.writeHead(200, { "content-type": "text/plain" });
        return res.end(`# TYPE unio_runtime_runs_total counter\nunio_runtime_runs_total ${counters.runs}\n# TYPE unio_runtime_runs_failed_total counter\nunio_runtime_runs_failed_total ${counters.failed}\n`);
      }
      if (!authorised(req)) return send(res, 401, { error: "unauthorized" });
      if (req.method === "POST" && path === "/v1/runs") {
        const body = await read(req);
        return send(res, 202, { id: start(async (job) => {
          const tracer = runTracer(String(body.orgId));
          const result = await run(body, { signal: job.abort.signal, onEvent: (e) => { job.trace.push(e); tracer.event(e); }, shouldPause: () => job.pause === true });
          tracer.end(result.status);
          return result;
        }) });
      }
      if (req.method === "POST" && path === "/v1/evaluations") {
        const { cases, ...body } = await read(req);
        return send(res, 202, { id: start((job) => evaluate(body, cases, job.abort.signal)) });
      }
      const match = /^\/v1\/runs\/([0-9a-f-]{36})(\/cancel|\/pause)?$/.exec(path);
      if (match) {
        const job = jobs.get(match[1]);
        if (!job) return send(res, 404, { error: "not_found" });
        if (match[2] === "/cancel" && req.method === "POST") job.abort.abort();
        if (match[2] === "/pause" && req.method === "POST") job.pause = true;
        return send(res, 200, { status: job.status, trace: job.trace, result: job.result });
      }
      if (req.method === "POST" && path === "/v1/embeddings") {
        const { texts } = await read(req);
        if (!Array.isArray(texts) || texts.length > 256 || !texts.every((t) => typeof t === "string")) return send(res, 422, { error: "texts must be up to 256 strings." });
        return send(res, 200, await embed(texts));
      }
      if (req.method === "POST" && path === "/v1/mcp/discover") {
        const { orgId, server } = await read(req);
        const { client } = await connectMcp(orgId, server);
        try {
          const { tools } = await client.listTools();
          return send(res, 200, { tools: tools.map((t) => ({ name: t.name, description: t.description ?? "", inputSchema: t.inputSchema })) });
        } finally { await client.close(); }
      }
      return send(res, 404, { error: "not_found" });
    } catch (e: any) {
      return send(res, 400, { error: String(e.message ?? e) });
    }
  });
}

if (process.argv[1]?.endsWith("server.js")) {
  const token = process.env.RUNTIME_TOKEN ?? "";
  if (token.length < 24) throw new Error("RUNTIME_TOKEN must be at least 24 characters.");
  await startTelemetry();
  createRuntime(token).listen(Number(process.env.PORT ?? 8090), "0.0.0.0");
}
