# UNIO Agent Factory
Design. Engineer. Test. Deploy.

A studio for building AI agents as real, versioned projects: design them visually or in code, run and debug them in an isolated runtime, gate releases on tests, and export them for VS Code or UNIO MCP.

**Status: a working version; not production-proven.** [docs/CHECKLIST.md](docs/CHECKLIST.md) says exactly what is verified and what is missing.

```sh
cp .env.example .env   # set the three secrets; add ANTHROPIC_API_KEY to use real models
docker compose -f infrastructure/docker/docker-compose.yml --env-file .env up --build -d
```
Open http://localhost:5180 and create an organisation.

- [Architecture](docs/architecture/README.md) · [Agent specification](docs/agent-specification/README.md) · [VS Code](docs/vscode-integration/README.md) · [UNIO MCP contract](integrations/unio-mcp/CONTRACT.md) · [Security](docs/security/README.md) · [Deployment and tests](docs/deployment/README.md)
