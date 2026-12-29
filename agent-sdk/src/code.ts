/** Custom code never runs in the runtime process: it is sent to the sandbox service. */
export async function runCode(source: string, input: unknown, timeoutMs: number, signal: AbortSignal, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  if (!env.SANDBOX_URL) throw new Error("Custom code tools need the sandbox service (SANDBOX_URL).");
  const response = await fetch(`${env.SANDBOX_URL.replace(/\/$/, "")}/execute`, {
    method: "POST", signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ source, input, timeoutMs }),
  });
  const body = (await response.json()) as { output?: string; error?: string };
  if (!response.ok || body.error !== undefined) throw new Error(body.error ?? `Sandbox returned HTTP ${response.status}.`);
  return body.output ?? "";
}
