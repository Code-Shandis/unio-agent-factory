# Deployment

## Local (Docker Compose)
```sh
cp .env.example .env   # set the three secrets and any model API key
docker compose -f infrastructure/docker/docker-compose.yml --env-file .env up --build -d
node infrastructure/docker/smoke.mjs
```
Studio: http://localhost:5180 (bound to this machine only).

### Optional overlays
| What | Add to the compose command |
|---|---|
| Keycloak (single sign-on) and OpenBao (secrets), development only | `-f infrastructure/docker/compose.dev-services.yml` |
| Prometheus, Grafana (http://127.0.0.1:3300), Loki, Tempo, OpenTelemetry collector | `-f infrastructure/monitoring/compose.monitoring.yml` |
| Your signed-in Claude Code CLI instead of an API key, personal use only | `-f infrastructure/docker/compose.claude.yml` |

For the last one, keep `node infrastructure/claude-bridge.mjs` running on the host. It reads `RUNTIME_TOKEN` from `.env`,
listens on `127.0.0.1:8791` (`CLAUDE_BRIDGE_PORT` changes it) and was tried with Docker Desktop only.

PostgreSQL now needs the pgvector extension. On an existing volume the migration reindexes the database once after the image change.

## Kubernetes
`infrastructure/helm/unio-factory` (lints and renders; **not deployed to a cluster**). Bring managed PostgreSQL and Redis, create the two secrets, build and push the three images, then `helm install`.

## Tests
| What | Command |
|---|---|
| Rails, packaging, adapter (real PostgreSQL and runtime) | `sh infrastructure/docker/test.sh` |
| Runtime | `cd agent-sdk && npm test` |
| Access control and input safety | `node infrastructure/tests/security.mjs <url>` (disposable stack only) |
| Load | `node infrastructure/tests/load.mjs <url>` (disposable stack only) |
| Sandbox, knowledge, Vault, SSO, UNIO publishing | `node infrastructure/docker/integration.mjs <url> <compose project>` with the dev services |
| Studio unit / browser | `cd frontend/unio-studio && npm test && npm run e2e` |
| MCP server | `cd mcp-server && UNIO_FACTORY_URL=http://127.0.0.1:5180 npm test` |
| VS Code extension | `cd mcp-server && npm ci && cd ../vscode-extension && npm ci && npm test` |
