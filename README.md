# UNIO Agent Factory

An open-source studio for building AI agents as real, versioned projects: design them visually or in code, run and debug
them in an isolated runtime, gate releases on tests, and export them for VS Code or UNIO MCP.

[Apache-2.0](LICENSE) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Code of Conduct](CODE_OF_CONDUCT.md)

![The visual designer: an agent with its model, tools, knowledge and a team of specialists](docs/images/designer.png)

**Status: a working version, not production-proven.** [docs/CHECKLIST.md](docs/CHECKLIST.md) says what is verified and
what is not. Real model calls have been verified only through the local Claude Code bridge; the direct provider API
adapters have not yet made a live call.

## What it does
- **Design:** a canvas, a multi-agent view and a code editor that all edit the same `agent.json`.
- **Build:** tools, MCP servers, sandboxed code tools, skills, memory and knowledge sources.
- **Test and debug:** playground, evaluation suites and datasets, breakpoints, live traces, human approval.
- **Ship:** checksummed releases, reviews, branches, Git sync, VS Code export and publishing to
  [UNIO MCP](integrations/unio-mcp/CONTRACT.md).

## A look at the studio

| Overview | New project |
|---|---|
| ![Overview with start actions and recent projects](docs/images/overview.png) | ![Project creation with template cards and project cards](docs/images/projects.png) |
| **Playground** | **Light theme** |
| ![A run with its reply, token use and execution trace](docs/images/playground.png) | ![The designer in the light theme](docs/images/designer-light.png) |

The design decisions behind it are in [DESIGN.md](frontend/unio-studio/DESIGN.md).

## Setup
You need [Docker](https://docs.docker.com/get-docker/) with Compose. Commands are for a POSIX shell (Git Bash on Windows).

```sh
git clone https://github.com/Code-Shandis/unio-agent-factory.git
cd unio-agent-factory
cp .env.example .env
```

Edit `.env` and replace the three `change-me` values; `openssl rand -hex 32` produces a suitable one. To use Claude
models also set `ANTHROPIC_API_KEY` (calls are billed to your account). Then:

```sh
docker compose -f infrastructure/docker/docker-compose.yml --env-file .env up --build -d
```

Open http://localhost:5180 and create an organisation. With no model key, choose the `scripted` provider under
**Model Providers** to try the studio; it echoes your input instead of calling a model.

**No API key?** On your own machine you can use the [Claude Code](https://code.claude.com) CLI you are signed in to. Start
the bridge, leave it running, and add the second compose file:

```sh
node infrastructure/claude-bridge.mjs
docker compose -f infrastructure/docker/docker-compose.yml -f infrastructure/docker/compose.claude.yml --env-file .env up --build -d
```

This is for your personal use only. Anthropic does not allow serving other people through a Claude subscription, so use
`ANTHROPIC_API_KEY` for anything shared or deployed.

Stop it with the same command ending in `down`. Your data stays in a Docker volume.

## Documentation
[Architecture](docs/architecture/README.md) · [Agent specification](docs/agent-specification/README.md) ·
[VS Code](docs/vscode-integration/README.md) · [UNIO MCP contract](integrations/unio-mcp/CONTRACT.md) ·
[Security](docs/security/README.md) · [Deployment and tests](docs/deployment/README.md)

## License
Copyright 2026 The UNIO Agent Factory contributors. Licensed under the [Apache License 2.0](LICENSE).
