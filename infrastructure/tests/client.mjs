// Shared by the security and load tests. Point them at a disposable stack: they create accounts and data.
export const origin = process.argv[2] ?? "http://127.0.0.1:5180";

export async function call(path, { method = "GET", body, token, raw } = {}) {
  const response = await fetch(`${origin}${raw ? "" : "/api/v1"}${path}`, {
    method,
    headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let value = text;
  try { value = JSON.parse(text); } catch { /* not JSON */ }
  return { status: response.status, body: value };
}

export async function organisation(label) {
  const email = `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
  const r = await call("/auth/register", { method: "POST", body: { organisation: label, email, password: "disposable-test-password" } });
  if (r.status >= 300) throw new Error(`register: ${r.status} ${JSON.stringify(r.body)}`);
  return { email, token: r.body.accessToken };
}
