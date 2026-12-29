# UNIO Agent Factory for VS Code

- **Activity bar**: your agents and their lifecycle stage.
- **Add Agent to This Workspace**: writes `.github/agents/*.agent.md`, `.github/skills/*/SKILL.md` and `.mcp.json`, so the agent appears in the native Chat agent picker.
- **Language model tools** (`unio_*`): let VS Code agents create, edit, validate, test and publish agents. Anything that changes state asks first.
- **MCP server**: the same operations, registered with VS Code once you sign in.

No Chat Participant API is used.

## Setup
1. Set `unio.factoryUrl` (default `http://localhost:5180`). Remote hosts must use https.
2. Run **UNIO: Sign In**. The token is kept in VS Code secret storage.

## Build
`npm install && npm run package` produces a `.vsix`; install it with **Extensions: Install from VSIX**.
