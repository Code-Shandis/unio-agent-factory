export interface ModelConfig {
  provider: "anthropic" | "openai" | "azure_openai" | "gemini" | "openai_compatible" | "scripted";
  model: string;
  effort?: string;
  maxOutputTokens?: number;
  outputFormat?: "text" | "json";
  temperature?: number;
  strategy?: "single" | "tool_loop" | "plan_execute" | "reflect";
  summarizeAfterTokens?: number;
}
export interface ToolSpec {
  name: string; kind: "builtin" | "mcp" | "code"; server?: string; description?: string;
  source?: string; inputSchema?: Record<string, unknown>;
  approval?: "never" | "always"; timeoutSeconds?: number; retries?: number;
}
export interface Member {
  name: string; description: string; instructions: string; tools?: string[]; delegatesTo?: string[];
  intelligence?: ModelConfig;
}
export interface Step { id: string; agent: string; dependsOn?: string[]; when?: { step: string; contains: string }; requiresApproval?: boolean; }
export interface AgentSpec {
  identity: { name: string; description: string; version: string };
  intelligence: ModelConfig;
  tools?: ToolSpec[];
  mcpServers?: McpServer[];
  skills?: string[];
  knowledge?: { name: string; path: string }[];
  memory?: { persistent?: boolean };
  inputSchema?: object;
  outputSchema?: object;
  limits?: Partial<Limits>;
  team?: Member[];
  workflow?: { steps: Step[] };
}
export interface McpServer { name: string; url?: string; transport?: "http" | "stdio"; command?: string; credentialRef?: string; }
export interface Limits {
  maxSteps: number; maxTotalTokens: number; maxCostUsd?: number; timeoutSeconds: number;
  maxDelegationDepth: number; maxParallelAgents: number; maxAgentRuns: number;
}
export interface ToolDef { name: string; description: string; inputSchema: Record<string, unknown>; }
export interface ToolCall { id: string; name: string; input: unknown; }
export interface ToolOutcome { id: string; name: string; output: string; isError: boolean; }
export interface ModelTurn {
  text: string; toolCalls: ToolCall[]; stop: "end" | "tool_use" | "continue" | "truncated" | "refused";
  usage: { inputTokens: number; outputTokens: number }; message: unknown; model?: string;
}
export interface Provider {
  user(text: string): unknown;
  results(outcomes: ToolOutcome[]): unknown[];
  turn(req: { system: string; history: unknown[]; tools: ToolDef[]; config: ModelConfig; outputSchema?: object; signal: AbortSignal }): Promise<ModelTurn>;
}
export interface TraceEvent { seq: number; ts: string; agent: string; type: string; data: any; }
export interface PendingApproval { id: string; tool: string; input: unknown; agent: string; }
export interface RunRequest {
  orgId: string;
  files: Record<string, string>;
  input: string;
  memory?: string[];
  approvals?: Record<string, boolean>;
  resume?: any;
  recording?: TraceEvent[];
  /** Tool names, "*" for every tool call, or "model" to stop before every model request. */
  breakpoints?: string[];
  /** Where knowledge_search also looks: the Factory's indexed sources for this project. */
  knowledge?: { url: string; token: string };
}
export interface RunResult {
  status: "succeeded" | "failed" | "awaiting_approval" | "paused" | "cancelled";
  output: string;
  error?: string;
  trace: TraceEvent[];
  usage: { inputTokens: number; outputTokens: number; costUsd: number | null };
  durationMs: number;
  memoryWrites: string[];
  pendingApprovals: PendingApproval[];
  resume?: any;
}
