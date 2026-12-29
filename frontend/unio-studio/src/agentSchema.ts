// Editor assistance for agent.json. The server's validator stays the authority; this mirrors its shape.
const name = { type: "string", pattern: "^[a-z0-9]+(-[a-z0-9]+)*$" };
const text = (description: string) => ({ type: "string", description });
const int = (minimum: number, maximum: number) => ({ type: "integer", minimum, maximum });
const list = (items: object) => ({ type: "array", items });
const object = (properties: Record<string, object>, required: string[] = []) => ({ type: "object", properties, required });
const oneOf = (...values: string[]) => ({ type: "string", enum: values });

const intelligence = object({
  provider: oneOf("anthropic", "openai", "azure_openai", "gemini", "openai_compatible", "scripted"),
  model: text("Model identifier, for example claude-opus-5-6"),
  effort: oneOf("low", "medium", "high", "xhigh", "max"),
  strategy: oneOf("single", "tool_loop", "plan_execute", "reflect"),
  maxOutputTokens: { type: "integer", minimum: 1 },
  summarizeAfterTokens: { type: "integer", minimum: 1000 },
  outputFormat: oneOf("text", "json"),
}, ["provider", "model"]);

export const agentSchema = object({
  schemaVersion: { const: "unio.agent/v1" },
  identity: object({ name, displayName: text("Shown to people"), description: text("What it does"), purpose: text("Why it exists"), version: text("Semantic version") }, ["name", "description", "version"]),
  intelligence,
  tools: list(object({
    name: { type: "string", pattern: "^[A-Za-z0-9_-]{1,64}$" }, kind: oneOf("builtin", "mcp", "code"), server: name,
    source: text("Code tools: tools/<name>.js"), inputSchema: { type: "object" }, description: text("Shown to the model"),
    approval: oneOf("never", "always"), timeoutSeconds: int(1, 300), retries: int(0, 5),
  }, ["name", "kind"])),
  mcpServers: list(object({ name, transport: oneOf("http", "stdio"), url: text("HTTP servers"), command: text("stdio: a server the runtime operator allowed"), credentialRef: { type: "string", pattern: "^(env|vault):[A-Z0-9_]{1,64}$" } }, ["name"])),
  skills: list(name),
  knowledge: list(object({ name, path: text("knowledge/<file>") }, ["name", "path"])),
  memory: object({ persistent: { type: "boolean" }, retentionDays: { type: "integer", minimum: 1 } }),
  limits: object({ maxSteps: int(1, 50), maxTotalTokens: int(1000, 2_000_000), timeoutSeconds: int(5, 900), maxDelegationDepth: int(0, 3), maxParallelAgents: int(1, 8), maxAgentRuns: int(1, 32), maxCostUsd: { type: "number", exclusiveMinimum: 0 } }),
  team: list(object({ name, description: text("When to delegate"), instructions: text("System prompt"), tools: list({ type: "string" }), delegatesTo: list(name), intelligence }, ["name", "description", "instructions"])),
  workflow: object({ steps: list(object({ id: { type: "string" }, agent: name, dependsOn: list({ type: "string" }), when: object({ step: { type: "string" }, contains: { type: "string" } }, ["step", "contains"]), requiresApproval: { type: "boolean" } }, ["id", "agent"])) }),
  inputSchema: { type: "object" },
  outputSchema: { type: "object" },
}, ["schemaVersion", "identity", "intelligence"]);
