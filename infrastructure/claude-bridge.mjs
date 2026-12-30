// Lets the runtime container use the Claude Code CLI you are signed in to on this machine, instead of an API key.
// For your own local use only: Anthropic does not allow routing other people's requests through a subscription.
//   node infrastructure/claude-bridge.mjs
import { spawn } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// The runtime and the bridge share RUNTIME_TOKEN; take it from the same .env that Compose reads.
if (!process.env.RUNTIME_TOKEN) process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
const token = process.env.RUNTIME_TOKEN;
if (!token) throw new Error("RUNTIME_TOKEN is not set.");
const port = Number(process.env.CLAUDE_BRIDGE_PORT ?? 8791);

// The CLI must use its own sign-in: an inherited key would be billed instead, and session variables change its behaviour.
const childEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  key === "CLAUDE_CODE_OAUTH_TOKEN" || !/^(CLAUDECODE|CLAUDE_CODE_.*|ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|RUNTIME_TOKEN)$/.test(key)));

const authorised = (header = "") => {
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${token}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
};

async function ask({ system, prompt, model, effort, schema, maxOutputTokens }, signal) {
  if (!/^[a-z0-9.[\]-]+$/i.test(model)) throw new Error("Invalid model name.");
  // An empty directory, so no project instructions are picked up.
  const cwd = await mkdtemp(join(tmpdir(), "claude-bridge-"));
  try {
    await writeFile(join(cwd, "system.txt"), system);
    const args = ["-p", "--safe-mode", "--tools", "", "--strict-mcp-config", "--no-session-persistence",
      "--system-prompt-file", "system.txt", "--output-format", "json", "--model", model,
      ...(effort ? ["--effort", effort] : []), ...(schema ? ["--json-schema", JSON.stringify(schema)] : [])];
    const env = { ...childEnv, ...(maxOutputTokens && { CLAUDE_CODE_MAX_OUTPUT_TOKENS: String(maxOutputTokens) }) };
    return await new Promise((resolve, reject) => {
      const child = spawn(process.env.CLAUDE_BIN ?? "claude", args, { cwd, env, signal, windowsHide: true });
      let out = "";
      let err = "";
      child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
      child.stderr.setEncoding("utf8").on("data", (d) => (err += d));
      child.on("error", reject);
      child.on("close", (code) => {
        try { resolve(JSON.parse(out)); } catch { reject(new Error(err.trim() || `claude exited with code ${code}.`)); }
      });
      child.stdin.on("error", () => {}); // The close handler reports why the process went away.
      child.stdin.end(prompt);
    });
  } finally {
    await rm(cwd, { recursive: true, force: true }).catch(() => {});
  }
}

createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/v1/turn" || !authorised(req.headers.authorization)) return res.writeHead(404).end();
  const stop = new AbortController();
  res.on("close", () => stop.abort());
  let body = "";
  for await (const chunk of req.setEncoding("utf8")) if ((body += chunk).length > 8_000_000) return res.destroy();
  // Answer at once and keep the line warm: a long turn would otherwise hit the caller's idle timeout.
  res.writeHead(200, { "content-type": "application/json" });
  const beat = setInterval(() => res.write(" "), 15_000);
  try {
    res.end(JSON.stringify(await ask(JSON.parse(body), stop.signal)));
  } catch (error) {
    res.end(JSON.stringify({ is_error: true, result: error.message }));
  } finally {
    clearInterval(beat);
  }
}).listen(port, "127.0.0.1", () => console.log(`Claude bridge listening on 127.0.0.1:${port}`));
