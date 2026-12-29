export interface Tool { name: string; kind: "builtin" | "mcp" | "code"; server?: string; source?: string; inputSchema?: object; approval?: "never" | "always"; description?: string; timeoutSeconds?: number; retries?: number; }
export interface Member { name: string; description: string; instructions: string; tools: string[]; delegatesTo: string[]; }
export interface Step { id: string; agent: string; dependsOn?: string[]; when?: { step: string; contains: string }; requiresApproval?: boolean; }
export interface Spec {
  identity: { name: string; displayName?: string; description: string; purpose?: string; version: string; [k: string]: unknown };
  intelligence: { provider: string; model: string; effort?: string; maxOutputTokens?: number; [k: string]: unknown };
  tools: Tool[];
  mcpServers: { name: string; url?: string; transport?: "http" | "stdio"; command?: string; credentialRef?: string }[];
  skills: string[];
  knowledge: { name: string; path: string }[];
  memory: { persistent: boolean; retentionDays: number };
  limits: Record<string, number>;
  team: Member[];
  workflow?: { steps: Step[] };
  canvas?: { positions: Record<string, { x: number; y: number }> };
}
