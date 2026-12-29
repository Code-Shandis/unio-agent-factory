/**
 * A spec only holds a reference.
 *   env:NAME   -> UNIO_SECRET_<ORG HEX>_<NAME> on the runtime
 *   vault:NAME -> the `value` field of secret/unio/<organisation id>/<NAME> in Vault or OpenBao (KV v2)
 * Both are namespaced by organisation, so one tenant can never name another's secret.
 */
export async function resolveSecret(orgId: string, ref: string, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const match = /^(env|vault):([A-Z0-9_]{1,64})$/.exec(ref);
  if (!match) throw new Error("Credential references must be env:NAME or vault:NAME.");
  const [, scheme, name] = match;
  const missing = () => new Error(`Secret '${name}' is not provisioned for this organisation.`);
  if (scheme === "env") {
    const value = env[`UNIO_SECRET_${orgId.replace(/-/g, "").toUpperCase()}_${name}`];
    if (!value) throw missing();
    return value;
  }
  if (!env.VAULT_ADDR || !env.VAULT_TOKEN) throw new Error("Vault is not configured on the runtime.");
  if (!/^[0-9a-f-]{36}$/i.test(orgId)) throw missing();
  const response = await fetch(`${env.VAULT_ADDR.replace(/\/$/, "")}/v1/${env.VAULT_MOUNT || "secret"}/data/unio/${orgId}/${name}`, {
    headers: { "x-vault-token": env.VAULT_TOKEN }, redirect: "error", signal: AbortSignal.timeout(10_000),
  });
  const value = response.ok ? ((await response.json()) as any).data?.data?.value : undefined;
  if (typeof value !== "string" || !value) throw missing();
  return value;
}
