// Drives the built MCP server over stdio. Set UNIO_FACTORY_URL to a running stack to exercise real calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const url = process.env.UNIO_FACTORY_URL;

async function connect(token) {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ["dist/server.js"], env: { UNIO_FACTORY_URL: url ?? "http://localhost:1", UNIO_FACTORY_TOKEN: token } }));
  return client;
}

test("lists the Factory tools with read-only hints", async () => {
  const client = await connect("x");
  const { tools } = await client.listTools();
  assert.equal(tools.length, 11);
  assert.equal(tools.find((t) => t.name === "unio_publish_agent").annotations.destructiveHint, true);
  assert.equal(tools.find((t) => t.name === "unio_get_agent").annotations.readOnlyHint, true);
  await client.close();
});

test("creates, validates and reads an agent on a running Factory", { skip: !url }, async () => {
  const stamp = Date.now();
  const registration = await fetch(`${url}/api/v1/auth/register`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ organisation: "mcp", email: `mcp-${stamp}@example.test`, password: "mcp-test-password" }),
  });
  const client = await connect((await registration.json()).accessToken);
  const call = async (name, args) => {
    const r = await client.callTool({ name, arguments: args });
    assert.ok(!r.isError, r.content[0].text);
    return JSON.parse(r.content[0].text);
  };
  await call("unio_create_agent", { name: `mcp-${stamp}`, description: "made over MCP" });
  assert.equal((await call("unio_validate_agent", { agent: `mcp-${stamp}` })).stage, "validated");
  assert.ok((await call("unio_get_agent", { agent: `mcp-${stamp}` })).files.length >= 3);
  await client.close();
});
