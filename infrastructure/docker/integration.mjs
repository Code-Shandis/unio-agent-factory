// Live checks of the optional services. Usage: node infrastructure/docker/integration.mjs <baseUrl> <composeProject>
// Needs compose.dev-services.yml; publishing checks run when UNIO_MCP_URL_FOR_API is set.
import { execFileSync } from "node:child_process";
const origin = process.argv[2] ?? "http://127.0.0.1:5180";
const compose = ["compose", "-p", process.argv[3] ?? "unio-factory", "-f", "infrastructure/docker/docker-compose.yml", "-f", "infrastructure/docker/compose.dev-services.yml"];
const docker = (args, env = {}) => execFileSync("docker", args, { encoding: "utf8", env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
let token;
async function api(path, method = "GET", body) {
  const r = await fetch(`${origin}/api/v1${path}`, { method, headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  const text = await r.text();
  const value = text && r.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text;
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${text.slice(0, 300)}`);
  return value;
}
const expect = (ok, label, detail) => { console.log(`${ok ? "PASS" : "FAIL"} ${label}`); if (!ok) { console.log(JSON.stringify(detail)?.slice(0, 1500)); process.exit(1); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(read, done, label) {
  for (let i = 0; i < 80; i++) {
    const value = await read().catch(() => undefined);
    if (value !== undefined && done(value)) return value;
    await sleep(750);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

const stamp = Date.now();
const session = await api("/auth/register", "POST", { organisation: "Integration", email: `it-${stamp}@example.test`, password: "integration-test-password" });
token = session.accessToken;
const project = await api("/projects", "POST", { name: `it-${stamp}` });
const base = `/projects/${project.id}`;
const save = async (path, content) => {
  const current = (await api(`${base}/files`)).find((f) => f.path === path);
  return api(`${base}/files`, "PUT", { path, content, revision: current?.revision });
};
const spec = JSON.parse((await api(`${base}/files`)).find((f) => f.path === "agent.json").content);
const name = spec.identity.name;
const real = structuredClone(spec);
spec.intelligence = { provider: "scripted", model: "test" };
spec.tools = [
  { name: "add", kind: "code", source: "tools/add.js", description: "Adds two numbers", inputSchema: { type: "object", properties: { a: { type: "number" }, b: { type: "number" } } } },
  { name: "knowledge_search", kind: "builtin" },
];
await save("tools/add.js", "module.exports = (i) => i.a + i.b");
await save("agent.json", JSON.stringify(spec));
await save("tests/script.json", JSON.stringify({ [name]: [{ toolCalls: [{ name: "add", input: { a: 40, b: 2 } }, { name: "knowledge_search", input: { query: "giraffe feeding rota" } }] }, { text: "done" }] }));
await api(`${base}/knowledge`, "POST", { name: "zoo", kind: "text", config: { content: "The giraffe feeding rota starts at seven." } });
await until(() => api(`${base}/knowledge`), (list) => list[0].status === "ready", "indexing");

const started = await api(`${base}/executions`, "POST", { kind: "playground", input: "go" });
const run = await until(() => api(`/executions/${started.id}`), (e) => !["queued", "running"].includes(e.status), "run");
const results = run.trace.filter((e) => e.type === "tool_result").map((e) => e.data.output);
expect(results.includes("42"), "custom code ran in the sandbox", run);
expect(results.some((r) => r.includes("seven")), "indexed knowledge searched during a run", results);

// The sandbox must not reach anything outside its own network.
let reached = true;
try { docker([...compose, "exec", "-T", "sandbox", "node", "-e", "fetch('http://api:8080/health/live',{signal:AbortSignal.timeout(4000)}).then(()=>process.exit(0),()=>process.exit(1))"]); } catch { reached = false; }
expect(!reached, "sandbox cannot reach the API", {});

// Vault: seed OpenBao, then resolve through the runtime's own code.
const org = JSON.parse(Buffer.from(token.split(".")[1], "base64url")).tid;
docker([...compose, "exec", "-T", "-e", "BAO_ADDR=http://127.0.0.1:8200", "-e", "BAO_TOKEN=local-root-only", "openbao", "bao", "kv", "put", `secret/unio/${org}/DEMO`, "value=from-the-vault"]);
const resolved = docker([...compose, "exec", "-T", "runtime", "node", "--input-type=module", "-e",
  `import {resolveSecret} from '/app/dist/secrets.js'; console.log(await resolveSecret('${org}','vault:DEMO'))`]).trim();
expect(resolved === "from-the-vault", "secret read from Vault (OpenBao)", resolved);

// Single sign-on through Keycloak: authorization code with PKCE, driven like a browser.
const email = "sso-user@example.test";
await api("/users", "POST", { email, password: "integration-test-password", role: "developer" }).catch(() => {});
const jar = new Map();
const browse = async (url, options = {}) => {
  const host = new URL(url).host;
  const r = await fetch(url, { ...options, redirect: "manual", headers: { ...options.headers, cookie: jar.get(host) ?? "" } });
  const set = r.headers.getSetCookie().map((c) => c.split(";")[0]);
  if (set.length) jar.set(host, set.join("; "));
  return r;
};
await until(() => fetch("http://127.0.0.1:8481/realms/unio/.well-known/openid-configuration").then((r) => r.status), (s) => s === 200, "keycloak");
const begin = await browse(`${origin}/api/v1/auth/oidc/start`);
const page = await (await browse(begin.headers.get("location"))).text();
const action = /<form[^>]+id="kc-form-login"[^>]+action="([^"]+)"/.exec(page)?.[1] ?? /action="([^"]+login-actions[^"]+)"/.exec(page)?.[1];
const submitted = await browse(action.replaceAll("&amp;", "&"), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ username: "sso-user", password: "local-test-only-password" }) });
const back = await browse(submitted.headers.get("location"));
const fragment = new URL(back.headers.get("location"), origin).hash;
if (fragment.includes("sso_error")) {
  // A second run against the same realm finds the subject already linked to the first run's organisation.
  expect(false, "single sign-on", decodeURIComponent(fragment));
}
const sso = await api("/auth/sso", "POST", { code: decodeURIComponent(fragment.replace("#sso=", "")) });
expect(sso.user.email === email && !!sso.accessToken, "single sign-on through Keycloak", sso);

if (process.env.UNIO_MCP_URL_FOR_API) {
  docker([...compose, "up", "-d", "--no-build", "--no-deps", "api", "worker"], { UNIO_MCP_ORGANISATION_ID: org });
  await until(() => api("/integrations/unio/health"), (h) => h.status === "reachable", "UNIO MCP");
  expect((await api("/integrations/unio/health")).agentRegistry === "available", "UNIO MCP exposes the agent registry", {});
  // Releases refuse the scripted provider, and no model key is used here, so the release row is prepared
  // with the real exporter and then published through the normal API.
  const release = docker([...compose, "exec", "-T", "api", "bin/rails", "runner",
    `p = Project.find('${project.id}'); files = p.file_map.except('tests/script.json'); files['agent.json'] = JSON.parse(${JSON.stringify(JSON.stringify(JSON.stringify(real)))}); ` +
    "p.replace_files!(files); u = p.owner; v = Version.snapshot!(p, u, 'it'); pkg = UnioPackaging::Exporters.call('unio', v.files); zip = UnioPackaging::Exporters.zip(pkg); " +
    "r = p.releases.create!(version: v, requested_by: u, approved_by: u, status: 'approved', agent_version: '0.1.0', checksum: Digest::SHA256.hexdigest(zip), package: zip, manifest: JSON.parse(pkg['manifest.json']).merge('owner' => u.email)); puts r.id"]).trim().split("\n").pop();
  await api(`/releases/${release}/publish`, "POST", {});
  const published = await until(() => api(`${base}/releases`), (l) => l[0].status !== "publishing", "publish");
  expect(published[0].status === "published" && published[0].remote.status === "registered", "published to UNIO MCP", published[0]);
  const deployed = await api(`/releases/${release}/deploy`, "POST", { environment: "Production" });
  expect(deployed.status === "pending_approval", "production deployment waits for approval in UNIO MCP", deployed);
  const synced = await api(`/releases/${release}/sync`, "POST", {});
  expect(synced.remote.deployments.length === 1, "remote state read back", synced);
}
