# Agent specification `unio.agent/v1`

A project is a set of files. `agent.json` is the canonical definition; the validator is `agent-packaging/lib/unio_packaging/validator.rb`.
A complete example is in [`examples/release-team`](../../examples/release-team).

| File | Purpose |
|---|---|
| `agent.json` | definition |
| `instructions/system.md` | system instructions (required) |
| `skills/<name>/SKILL.md` | skills; frontmatter `name` = folder, `description` <= 1024 |
| `knowledge/*` | text searched by `knowledge_search` |
| `evaluations/evaluation-suite.json` | release gate |
| `tests/script.json` | turns for the `scripted` test provider |

## Domain model
`identity {id, name, displayName, description, purpose, category, version, tags}` (owner, organisation and status are held by the Factory)
`intelligence {provider, model, effort, maxOutputTokens, strategy, outputFormat, temperature*}` (*not for Anthropic)
`tools [{name, kind: builtin|mcp, server, approval, timeoutSeconds, retries}]`
`mcpServers [{name, url, credentialRef: "env:NAME"}]` Streamable HTTP only
`skills [name]`, `knowledge [{name, path}]`, `memory {persistent, retentionDays}`
`limits {maxSteps, maxTotalTokens, maxCostUsd, timeoutSeconds, maxDelegationDepth, maxParallelAgents, maxAgentRuns}` capped by the platform
`team [{name, description, instructions, tools, delegatesTo, intelligence?}]`
`workflow.steps [{id, agent, dependsOn, when {step, contains}, requiresApproval}]`
`inputSchema`, `outputSchema` (JSON Schema), `canvas.positions`

`strategy` is recorded but does not yet change execution: every agent runs the same bounded tool loop.

## Package contract `unio.agent-package/v1`
A deterministic zip of the project plus `manifest.json`:
`{contract, target, agent, specification, entry, requires {mcpServers, secrets, modelProvider, model}, files [{path, sha256, bytes}], contentDigest}`.
Releases add `organisationId`, `owner` and `evidence {testExecutionId, passed, total}`. The release checksum is the SHA-256 of the zip. Packages are not cryptographically signed; transport requests are.

Export targets: `unio`, `portable`, `vscode`, `vscode-plugin`.
