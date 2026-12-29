// Access-control and input-safety checks against a running stack. This is a regression test, not a penetration test.
// Usage: node infrastructure/tests/security.mjs [origin]
import { call, organisation } from "./client.mjs";

let failed = 0;
const check = (ok, label, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${ok ? "" : ` (${detail})`}`);
  if (!ok) failed++;
};
const expect = async (label, statuses, path, options) => {
  const r = await call(path, options);
  check(statuses.includes(r.status), label, `${options?.method ?? "GET"} ${path} -> ${r.status}`);
  return r;
};

const owner = await organisation("sec-a");
const outsider = await organisation("sec-b");
const project = (await call("/projects", { method: "POST", token: owner.token, body: { name: "sec-target", description: "Security target." } })).body;
const id = project.id;

// Another organisation sees nothing of it, and cannot tell it exists.
for (const path of [`/projects/${id}`, `/projects/${id}/files`, `/projects/${id}/executions`, `/projects/${id}/releases`, `/projects/${id}/versions`,
  `/projects/${id}/branches`, `/projects/${id}/reviews`, `/projects/${id}/grants`, `/projects/${id}/knowledge`, `/projects/${id}/git`,
  `/projects/${id}/memory`, `/projects/${id}/proposals`, `/projects/${id}/export?target=portable`]) {
  await expect(`other organisation: ${path.replace(id, ":id")}`, [404], path, { token: outsider.token });
}
await expect("other organisation cannot write a file", [404], `/projects/${id}/files`, { method: "PUT", token: outsider.token, body: { path: "x.md", content: "x" } });
await expect("other organisation cannot delete", [403, 404], `/projects/${id}`, { method: "DELETE", token: outsider.token });

// Roles inside one organisation.
const password = "disposable-test-password";
for (const role of ["viewer", "developer"]) {
  const email = `${role}-${Date.now()}@example.test`;
  await call("/users", { method: "POST", token: owner.token, body: { email, password, role } });
  const token = (await call("/auth/login", { method: "POST", body: { email, password } })).body.accessToken;
  await expect(`${role} can read`, [200], `/projects/${id}/files`, { token });
  if (role === "viewer") {
    await expect("viewer cannot write", [403], `/projects/${id}/files`, { method: "PUT", token, body: { path: "x.md", content: "x" } });
    await expect("viewer cannot run", [403], `/projects/${id}/executions`, { method: "POST", token, body: { kind: "playground", input: "x" } });
    await expect("viewer cannot read the audit trail", [403], "/audit", { token });
  }
  await expect(`${role} cannot create users`, [403], "/users", { method: "POST", token, body: { email: "z@example.test", password, role: "admin" } });
  await expect(`${role} cannot change access`, [403], `/projects/${id}/access`, { method: "PUT", token, body: { visibility: "organisation" } });
  await expect(`${role} cannot delete another's project`, [403], `/projects/${id}`, { method: "DELETE", token });
}

// Tokens.
const [header, payload, signature] = owner.token.split(".");
const none = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${payload}.`;
await expect("no token", [401], "/projects");
await expect("unsigned token", [401], "/projects", { token: none });
await expect("altered signature", [401], "/projects", { token: `${header}.${payload}.${signature.split("").reverse().join("")}` });

// Hostile input.
for (const path of ["../outside.md", "/etc/passwd", "a/../../b"]) {
  const r = await call(`/projects/${id}/files`, { method: "PUT", token: owner.token, body: { path, content: "x" } });
  check(r.status === 422, `path '${path}' is refused`, r.status);
}
const leak = await call(`/projects/${id}/validation`, { method: "POST", token: owner.token, body: { files: { "notes.md": `key sk-ant-api03-${"A".repeat(40)}` } } });
check(leak.body.issues?.some((i) => i.code === "security.secret"), "a committed secret is reported", JSON.stringify(leak.body).slice(0, 200));

// Server-side requests to internal hosts.
for (const [name, url] of [["internal", "http://api:8080/metrics"], ["loopback", "http://127.0.0.1:8080/health/live"], ["metadata", "http://169.254.169.254/latest/meta-data"]]) {
  const added = await call(`/projects/${id}/knowledge`, { method: "POST", token: owner.token, body: { name, kind: "rest", config: { url } } });
  if (added.status >= 400) { check(true, `source pointing at ${name} address is refused`); continue; }
  let source;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    source = (await call(`/projects/${id}/knowledge`, { token: owner.token })).body.find((s) => s.name === name);
    if (!["queued", "indexing"].includes(source.status)) break;
  }
  check(source.status === "failed" && source.chunks === 0, `source pointing at ${name} address is refused`, `${source.status} ${source.chunks}`);
}
await expect("internal knowledge endpoint is not exposed by the public proxy", [401, 403, 404, 405], `/internal/knowledge/${id}`, { raw: true, method: "POST", token: owner.token, body: { query: "x" } });

console.log(failed ? `${failed} check(s) failed.` : "All checks passed.");
process.exitCode = failed ? 1 : 0;
