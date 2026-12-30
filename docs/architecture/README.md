# Architecture

## 1. System
```mermaid
flowchart LR
  UI[Studio<br/>React] --> API[Factory API<br/>Rails]
  EXT[VS Code extension] --> API
  MCPC[MCP clients] --> MCPS[Factory MCP server] --> API
  API --> PG[(PostgreSQL)]
  API --> Q[(Redis)] --> W[Sidekiq worker]
  W --> RT[Agent runtime<br/>Node, isolated]
  RT --> LLM[Model providers]
  RT -. local development only .-> BR[Claude bridge<br/>on the host] --> CLI[Claude Code CLI]
  RT --> MCP[MCP servers]
  W -- HTTPS, signed, idempotent --> UNIO[UNIO MCP]
  UNIO -- signed webhooks --> API
```
| Module | Where |
|---|---|
| Agent management, testing, publishing, IAM | `backend/` |
| Builder | `backend/app/services/proposal_builder.rb` |
| Generation and packaging | `agent-packaging/` (no Rails dependency) |
| Execution and evaluation | `agent-sdk/` |
| Local Claude Code bridge | `infrastructure/claude-bridge.mjs`, `agent-sdk/src/providers/claude-bridge.ts` |
| UNIO MCP integration | `integrations/unio-mcp/` |
| VS Code integration | `vscode-extension/`, `mcp-server/` |

## 2. Agent domain model and 3. specification
See [../agent-specification](../agent-specification/README.md). 4. The package specification is there too.

## 5. VS Code: [../vscode-integration](../vscode-integration/README.md). 6. UNIO MCP: [contract](../../integrations/unio-mcp/CONTRACT.md).

## 7. Lifecycle
The stage is derived from facts about the current content digest, so an edit returns the agent to the start.
```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> validated: no validation errors
  validated --> tested: evaluation suite passes
  tested --> built: release packaged
  built --> approved: administrator
  approved --> publishing
  publishing --> published
  publishing --> approved: blocked or failed
  published --> draft: content changes
```

## 8. Multi-agent orchestration
```mermaid
flowchart TD
  S[Supervisor] -- delegate tool, depth <= maxDelegationDepth --> P[Planner]
  S --> R[Reviewer]
  subgraph or a declared workflow
    A[step plan] --> B[step build] -- when output contains PASS --> C[step ship: approval gate]
  end
```
Delegation and workflow graphs must be acyclic. Every run shares one token/cost budget, deadline, `maxAgentRuns` and `maxParallelAgents`.

## 9. Database
```mermaid
erDiagram
  organisations ||--o{ users : has
  organisations ||--o{ projects : owns
  organisations ||--o{ audit_events : records
  projects ||--o{ project_files : contains
  projects ||--o{ versions : snapshots
  projects ||--o{ executions : runs
  projects ||--o{ releases : releases
  projects ||--o{ proposals : "AI changes"
  projects ||--o{ memory_entries : remembers
  versions ||--o{ releases : "packaged as"
  executions ||--o| proposals : produces
```
## 10. Security: [../security](../security/README.md). 11. Deployment: [../deployment](../deployment/README.md).

## 12. Repository
`backend/ frontend/unio-studio/ agent-sdk/ agent-packaging/ integrations/unio-mcp/ vscode-extension/ mcp-server/ infrastructure/ docs/ examples/ .github/`

## 13. Roadmap
Status per phase is in [../CHECKLIST.md](../CHECKLIST.md). Next, in order: (1) UNIO MCP agent registry, (2) run against live models, (3) OIDC and per-project roles, (4) sandbox for custom code tools, (5) embeddings with pgvector, (6) OpenTelemetry, (7) git integration.

## 14. Technical risks
| Risk | Impact | Mitigation / state |
|---|---|---|
| UNIO MCP has no agent registry and is mid-rewrite | cannot publish | probe OpenAPI; contract written; **open** |
| Direct provider APIs untested live | adapters may fail on first real call | adapter unit test only; only the local CLI bridge has run live; **open** |
| Prompt injection via tool output or knowledge | unwanted actions | tools are allow-listed per agent, approvals, limits; approval must be set per tool; **partly mitigated** |
| SSRF through MCP URLs | internal access | private ranges blocked; DNS rebinding **open** |
| Shared model API keys across organisations | cost abuse | disable registration; per-tenant keys and quotas **open** |
| Runtime run state is in memory | a restart fails running executions | single replica; **open** |
| VS Code formats change | broken exports | generators isolated in `exporters.rb`; verified against docs, not in the picker |
| Regex assertions from tenants | event-loop stall (ReDoS) | **open** |

## Decisions
1. **The project files are the source of truth.** The canvas, forms, editor, builder and extension all edit `agent.json`, so no view can drift.
2. **Agents run in a separate runtime**, never in Rails; it has no database access or signing keys.
3. **Canonical spec separate from targets.** VS Code files are generated, never edited back.
4. **Lifecycle is derived**, not stored.
5. **Releases are bound to a content digest** that passed tests.
6. **Secrets are references** (`env:NAME`), resolved per tenant in the runtime, as UNIO MCP does.
7. **No invented UNIO endpoints.** Missing ones are probed and reported.
8. **The CLI bridge is opt-in and personal.** The CLI's own tools are off, so approvals, limits and the sandbox apply as with the API.
