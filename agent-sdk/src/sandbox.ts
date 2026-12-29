import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

/**
 * Runs custom tool code. The real boundary is where this runs: a container with no secrets, a read-only
 * filesystem and a network that reaches only the runtime. Each call is also a fresh Node process with an
 * empty environment, the permission model (no files, child processes or workers) and a memory limit.
 */
const RUNNER = fileURLToPath(new URL("./sandbox-runner.js", import.meta.url));

export function execute(source: string, input: unknown, timeoutMs: number): Promise<{ output?: string; error?: string }> {
  return new Promise((resolve) => {
    const permission = process.allowedNodeEnvironmentFlags.has("--permission") ? "--permission" : "--experimental-permission";
    const child = spawn(process.execPath, [permission, `--allow-fs-read=${RUNNER}`, "--max-old-space-size=64", "--no-warnings", RUNNER], { env: {}, stdio: "pipe" });
    let out = "", err = "", timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, Math.min(timeoutMs, 30_000));
    child.stdout.on("data", (d) => { if ((out += d).length > 100_000) child.kill("SIGKILL"); });
    child.stderr.on("data", (d) => { if (err.length < 2000) err += d; });
    child.stdin.on("error", () => {});
    child.on("close", (code) => {
      clearTimeout(timer);
      try {
        if (code === 0) return resolve(JSON.parse(out));
      } catch { /* fall through to the error */ }
      resolve({ error: timedOut ? "Timed out." : err.split("\n").find((l) => l.trim()) || "The tool process failed." });
    });
    child.stdin.end(JSON.stringify({ source, input }));
  });
}

export function createSandbox() {
  return createServer(async (req, res) => {
    const send = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    try {
      if (req.url === "/health/live") return send(200, { status: "ok" });
      if (req.method !== "POST" || req.url !== "/execute") return send(404, { error: "not_found" });
      let raw = "";
      for await (const chunk of req) if ((raw += chunk).length > 1_200_000) return send(413, { error: "Request too large." });
      const { source, input, timeoutMs } = JSON.parse(raw);
      return send(200, await execute(String(source), input, Number(timeoutMs) || 10_000));
    } catch (e: any) {
      return send(400, { error: String(e.message ?? e) });
    }
  });
}

if (process.argv[1]?.endsWith("sandbox.js")) createSandbox().listen(Number(process.env.PORT ?? 8095), "0.0.0.0");
