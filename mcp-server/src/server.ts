#!/usr/bin/env node
// UNIO Agent Factory as an MCP server (stdio). Configure UNIO_FACTORY_URL and UNIO_FACTORY_TOKEN.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { FactoryClient, operations } from "./client.js";

const client = new FactoryClient(process.env.UNIO_FACTORY_URL ?? "http://localhost:5180", process.env.UNIO_FACTORY_TOKEN ?? "");
const server = new McpServer({ name: "unio-agent-factory", version: "0.1.0" });

for (const op of operations) {
  const shape = Object.fromEntries(Object.entries(op.input).map(([key, v]) => [key, v.required ? z.string().describe(v.description) : z.string().describe(v.description).optional()]));
  server.registerTool(op.name, {
    description: op.description,
    inputSchema: shape,
    // MCP clients use these hints to ask the user before running a tool.
    annotations: { readOnlyHint: !op.confirm, destructiveHint: ["unio_publish_agent", "unio_update_agent"].includes(op.name) },
  }, async (args: Record<string, unknown>, extra: { signal: AbortSignal }) => {
    try {
      return { content: [{ type: "text" as const, text: JSON.stringify(await op.run(client, args, extra.signal), null, 2) }] };
    } catch (e: any) {
      return { isError: true, content: [{ type: "text" as const, text: String(e.message ?? e) }] };
    }
  });
}

await server.connect(new StdioServerTransport());
