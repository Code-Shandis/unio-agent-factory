/** REST client for UNIO Agent Factory, shared by the MCP server and the VS Code extension. */
export interface ProjectSummary { id: string; name: string; stage: string; owner: string; }
export interface ProjectFile { path: string; content: string; revision: number; }

export class FactoryClient {
  constructor(private baseUrl: string, private token: string) {
    const url = new URL(baseUrl);
    if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      throw new Error("Use https for a Factory that is not on this machine.");
    }
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  async request<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
    const response = await fetch(`${this.baseUrl}/api/v1${path}`, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
      headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const value: any = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) throw new Error(value?.title ?? `Factory returned HTTP ${response.status}.`);
    return value as T;
  }

  projects() { return this.request<ProjectSummary[]>("/projects"); }
  async project(idOrName: string): Promise<ProjectSummary> {
    const found = (await this.projects()).find((p) => p.id === idOrName || p.name === idOrName);
    if (!found) throw new Error(`No agent called '${idOrName}'.`);
    return found;
  }
  files(id: string) { return this.request<ProjectFile[]>(`/projects/${id}/files`); }
  async saveFile(id: string, path: string, content: string) {
    const current = (await this.files(id)).find((f) => f.path === path);
    return this.request(`/projects/${id}/files`, "PUT", { path, content, revision: current?.revision });
  }
  validation(id: string) { return this.request(`/projects/${id}/validation`); }
  create(name: string, description: string) { return this.request<ProjectSummary>("/projects", "POST", { name, description }); }
  export(id: string, target: string) { return this.request<{ files: Record<string, string> }>(`/projects/${id}/export?target=${target}&as=json`); }
  async run(id: string, kind: "playground" | "test", input = "", signal?: AbortSignal) {
    let run = await this.request(`/projects/${id}/executions`, "POST", { kind, input });
    while (["queued", "running"].includes(run.status)) {
      if (signal?.aborted) {
        await this.request(`/executions/${run.id}/cancel`, "POST", {});
        throw new Error("Cancelled.");
      }
      await new Promise((r) => setTimeout(r, 700));
      run = await this.request(`/executions/${run.id}`);
    }
    return run;
  }
  executions(id: string) { return this.request(`/projects/${id}/executions`); }
  execution(id: string) { return this.request(`/executions/${encodeURIComponent(id)}`); }
  releases(id: string) { return this.request<any[]>(`/projects/${id}/releases`); }
  build(id: string) { return this.request(`/projects/${id}/releases`, "POST", {}); }
  publish(releaseId: string) { return this.request(`/releases/${encodeURIComponent(releaseId)}/publish`, "POST", {}); }
  unioServers() { return this.request("/integrations/unio/servers"); }
  discover(id: string, server: string) { return this.request(`/projects/${id}/discover`, "POST", { server }); }
}

/** Operations exposed to agents. One definition for MCP and for VS Code language model tools. */
export interface Operation {
  name: string;
  description: string;
  input: Record<string, { type: "string"; description: string; required?: boolean; enum?: string[] }>;
  /** Set when the operation changes something: the message a human confirms. */
  confirm?: (args: any) => string;
  run: (client: FactoryClient, args: any, signal?: AbortSignal) => Promise<unknown>;
}

const agent = { type: "string" as const, description: "Agent project name or id", required: true };

export const operations: Operation[] = [
  { name: "unio_list_agents", description: "List agent projects and their lifecycle stage.", input: {}, run: (c) => c.projects() },
  { name: "unio_create_agent", description: "Create a new agent project from a name (lowercase-with-hyphens) and a description.",
    input: { name: { type: "string", description: "Agent name", required: true }, description: { type: "string", description: "What the agent does", required: true } },
    confirm: (a) => `Create the agent '${a.name}' in UNIO Agent Factory?`, run: (c, a) => c.create(a.name, a.description) },
  { name: "unio_get_agent", description: "Get an agent's specification and project files.", input: { agent },
    run: async (c, a) => { const p = await c.project(a.agent); return { ...p, files: await c.files(p.id) }; } },
  { name: "unio_update_agent", description: "Replace one project file of an agent (agent.json, instructions/system.md, a skill, and so on).",
    input: { agent, path: { type: "string", description: "File path", required: true }, content: { type: "string", description: "Complete new content", required: true } },
    confirm: (a) => `Overwrite ${a.path} of agent '${a.agent}'?`,
    run: async (c, a) => { const p = await c.project(a.agent); await c.saveFile(p.id, a.path, a.content); return c.validation(p.id); } },
  { name: "unio_validate_agent", description: "Validate an agent and list problems.", input: { agent },
    run: async (c, a) => c.validation((await c.project(a.agent)).id) },
  { name: "unio_test_agent", description: "Run one prompt against an agent, or its evaluation suite when no prompt is given. Uses model tokens and may call the agent's tools.",
    input: { agent, prompt: { type: "string", description: "Prompt; omit to run the evaluation suite" } },
    confirm: (a) => `Run agent '${a.agent}'? This uses model tokens and may call its tools.`,
    run: async (c, a, signal) => {
      const run = await c.run((await c.project(a.agent)).id, a.prompt ? "playground" : "test", a.prompt ?? "", signal);
      return { id: run.id, status: run.status, result: run.result, approvals: run.approvals };
    } },
  { name: "unio_publish_agent", description: "Publish the approved release of an agent to UNIO MCP. A release must first be built and approved in the Factory.",
    input: { agent }, confirm: (a) => `PUBLISH agent '${a.agent}' to UNIO MCP?`,
    run: async (c, a) => {
      const release = (await c.releases((await c.project(a.agent)).id)).find((r) => r.status === "approved");
      if (!release) throw new Error("There is no approved release. Build it and have an administrator approve it in the Factory first.");
      return c.publish(release.id);
    } },
  { name: "unio_list_mcp_servers", description: "List MCP servers registered in UNIO MCP.", input: {}, run: (c) => c.unioServers() },
  { name: "unio_discover_tools", description: "List the tools of an MCP server configured on an agent.",
    input: { agent, server: { type: "string", description: "Server name in agent.json", required: true } },
    run: async (c, a) => c.discover((await c.project(a.agent)).id, a.server) },
  { name: "unio_get_execution_logs", description: "Get the trace of an execution, or list an agent's recent executions.",
    input: { agent, execution: { type: "string", description: "Execution id" } },
    run: async (c, a) => (a.execution ? c.execution(a.execution) : c.executions((await c.project(a.agent)).id)) },
  { name: "unio_get_agent_metrics", description: "Summarise an agent's recent runs: counts by outcome. Production metrics stay in UNIO MCP.", input: { agent },
    run: async (c, a) => {
      const runs: any[] = await c.executions((await c.project(a.agent)).id);
      const counts: Record<string, number> = {};
      for (const r of runs) counts[`${r.kind}:${r.status}`] = (counts[`${r.kind}:${r.status}`] ?? 0) + 1;
      return { recentRuns: runs.length, counts };
    } },
];

export function inputSchema(op: Operation) {
  return {
    type: "object",
    properties: Object.fromEntries(Object.entries(op.input).map(([k, v]) => [k, { type: v.type, description: v.description }])),
    required: Object.entries(op.input).filter(([, v]) => v.required).map(([k]) => k),
  };
}
