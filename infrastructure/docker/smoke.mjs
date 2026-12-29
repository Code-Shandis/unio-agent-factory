// Smoke test of a running stack: node infrastructure/docker/smoke.mjs [baseUrl]
const base = `${process.argv[2] ?? "http://127.0.0.1:5180"}/api/v1`;
let token;
async function api(path, method = "GET", body) {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, body: text && r.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text };
}
const expect = (ok, label, detail) => { console.log(`${ok ? "PASS" : "FAIL"} ${label}`); if (!ok) { console.log(detail); process.exit(1); } };
async function wait(id) {
  for (let i = 0; i < 60; i++) {
    const { body } = await api(`/executions/${id}`);
    if (!["queued", "running"].includes(body.status)) return body;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("timed out");
}

const stamp = Date.now();
const reg = await api("/auth/register", "POST", { organisation: "Smoke", email: `smoke-${stamp}@example.test`, password: "smoke-test-password" });
expect(reg.status === 201, "register", reg);
token = reg.body.accessToken;
const project = await api("/projects", "POST", { name: `smoke-${stamp}` });
expect(project.status === 201, "create project", project);
const files = `/projects/${project.body.id}/files`;
const spec = (await api(files)).body.find((f) => f.path === "agent.json");
const value = JSON.parse(spec.content);
value.intelligence = { provider: "scripted", model: "test" };
expect((await api(files, "PUT", { path: "agent.json", content: JSON.stringify(value, null, 2), revision: spec.revision })).status === 200, "save agent.json");
const run = await wait((await api(`/projects/${project.body.id}/executions`, "POST", { kind: "playground", input: "ping" })).body.id);
expect(run.status === "succeeded" && run.result.output === "SCRIPTED: ping", "run via Sidekiq and runtime", run);
const tests = await wait((await api(`/projects/${project.body.id}/executions`, "POST", { kind: "test" })).body.id);
expect(tests.status === "succeeded", "evaluation suite", tests);
const plugin = await api(`/projects/${project.body.id}/export?target=vscode-plugin&as=json`);
expect(plugin.status === 200 && "plugin.json" in plugin.body.files, "plugin export", plugin);
const release = await api(`/projects/${project.body.id}/releases`, "POST");
expect(release.status === 422, "scripted agent cannot be released", release);
const health = await api("/integrations/unio/health");
expect(health.body.status === "not_configured", "UNIO MCP reported as not configured", health);
