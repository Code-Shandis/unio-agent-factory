# VS Code integration

Formats were checked against the VS Code documentation on 2026-12-29.

| Export | Files |
|---|---|
| Workspace | `.github/agents/<name>.agent.md`, `.github/skills/<skill>/SKILL.md`, `.mcp.json` |
| Agent plugin (Agent Plugins 1.0) | `plugin.json` with `$schema`, `com.github.copilot/agents/`, `skills/`, `mcp.json` |

Frontmatter used: `name`, `description`, `argument-hint`, `tools` (`<server>/<tool>`, `search`, `agent`), `agents`, `handoffs`, `user-invocable`. `model` is omitted so the user's selection applies. Credentials are never exported.

Behaviour that does not carry over: approval rules become an instruction in the agent body, execution limits and workflows are enforced only by the UNIO runtime, and `memory_save` and `current_time` have no VS Code equivalent.

Extension: activity bar, tree, commands, secret storage sign-in, 11 language model tools with confirmation on anything that changes state, and an MCP server definition provider. No Chat Participant API.

**Install for all workspaces** writes the agent and its skills to `~/.copilot/agents` and `~/.copilot/skills`, after confirmation. MCP server settings stay workspace-only.

**Verified** in VS Code 1.151.1: the extension loads, registers its commands and tools, and refuses tool calls when signed out. `npm test` downloads VS Code into `.vscode-test/` unless `VSCODE_PATH` points at one. **Not verified:** selecting a generated agent in the Chat agent picker, which needs a person signed in to Copilot.
