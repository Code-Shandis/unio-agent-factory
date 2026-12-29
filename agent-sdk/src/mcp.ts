import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { assertPublicUrl } from "./egress.js";
import { resolveSecret } from "./secrets.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { McpServer } from "./types.js";

/** STDIO servers start processes, so only commands the operator listed in UNIO_STDIO_SERVERS can run. */
export function stdioCommand(alias: string | undefined, env: NodeJS.ProcessEnv = process.env): { command: string; args: string[] } {
  const allowed = JSON.parse(env.UNIO_STDIO_SERVERS || "{}");
  if (!alias || !Object.hasOwn(allowed, alias)) throw new Error(`STDIO server '${alias}' is not allowed on this runtime.`);
  return { command: allowed[alias].command, args: allowed[alias].args ?? [] };
}

export async function connectMcp(orgId: string, server: McpServer) {
  if (server.transport === "stdio") {
    const client = new Client({ name: "unio-agent-runtime", version: "0.1.0" });
    // The child gets no runtime environment variables, so it cannot read model keys or tenant secrets.
    await client.connect(new StdioClientTransport({ ...stdioCommand(server.command), env: { PATH: process.env.PATH ?? "" } }));
    return { client, secret: undefined };
  }
  const url = await assertPublicUrl(server.url!);
  const headers: Record<string, string> = {};
  let secret: string | undefined;
  if (server.credentialRef) {
    if (url.protocol !== "https:") throw new Error("Credentials are only sent over https.");
    secret = await resolveSecret(orgId, server.credentialRef);
    headers.authorization = `Bearer ${secret}`;
  }
  const client = new Client({ name: "unio-agent-runtime", version: "0.1.0" });
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers },
    fetch: async (input, init) => {
      await assertPublicUrl(String(input));
      return fetch(input, { ...init, redirect: "error" });
    },
  });
  await client.connect(transport);
  return { client, secret };
}
