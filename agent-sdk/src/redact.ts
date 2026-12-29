const PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bsk-[A-Za-z0-9_-]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{36,}/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/g,
  /((?:password|secret|api[_-]?key|access[_-]?token)["']?\s*[:=]\s*["']?)[^\s"',}]{6,}/gi,
];

export function redactText(text: string, known: string[] = []): string {
  let out = text;
  for (const secret of known) if (secret.length >= 6) out = out.split(secret).join("[REDACTED]");
  for (const p of PATTERNS) out = out.replace(p, (_m, prefix) => (typeof prefix === "string" && /[:=]/.test(prefix) ? `${prefix}[REDACTED]` : "[REDACTED]"));
  return out;
}

export function redact(value: unknown, known: string[] = []): any {
  if (typeof value === "string") return redactText(value, known);
  if (Array.isArray(value)) return value.map((v) => redact(v, known));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, known)]));
  return value;
}
