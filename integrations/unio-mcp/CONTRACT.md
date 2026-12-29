# UNIO MCP integration contract

## What UNIO MCP has today
Inspected 2026-12-29 in `UnioMcp/src/backend/control` (Rails 8.1, which replaces the .NET service).

| Capability | State |
|---|---|
| `GET /health/live`, `/health/ready`, `/metrics`, `/openapi/v1.json` | exists |
| `GET/POST /api/v1/mcp-servers`, enable/disable/delete; `GET /api/v1/runtime/*` | exists |
| Auth: HS256 bearer JWT, tenant from `tid`; dev-only `/dev/token` | exists. **No OAuth 2.1 / OIDC yet** |
| Errors: RFC 7807 with `code` and `correlationId` | exists |
| Agent registry, package intake, deployments, approvals, status callbacks | added on 2026-12-29 (commit 86316c9) |

The Factory probes UNIO's OpenAPI document and reports publishing as *blocked* against a UNIO without these paths.

## Agent package API
All endpoints are tenant-scoped by the token.

### `POST /api/v1/agent-packages`
Headers: `Authorization`, `Idempotency-Key`, `X-Correlation-ID`, `X-Unio-Timestamp`, `X-Unio-Signature`.
```json
{ "manifest": { "contract": "unio.agent-package/v1", "...": "see docs/agent-specification" }, "package": "<base64 zip>", "sha256": "<hex of the zip>" }
```
UNIO verifies the signature (`sha256=HMAC(key, "<timestamp>.<raw body>")`, 5 minute window; required outside Development), the zip and manifest checksums, and rejects unsafe paths and oversized archives. Returns `201`, or `200` when the same content is already registered, with `{ id, agent, version, sha256, status, deployments }`; `409` if the version exists with different content.

### `GET /api/v1/agent-packages/{id}`
### `POST /api/v1/agent-packages/{id}/deployments` `{ "environment" }`
Development, Staging or Production. Production starts as `pending_approval`.
### `POST /api/v1/agent-packages/{id}/deployments/{deploymentId}/approve`
By a different token subject than the one that requested it.

### Callbacks to the Factory: `POST /webhooks/unio-mcp`
Same signature scheme, secret `AGENT_WEBHOOK_SECRET` (UNIO) = `UNIO_MCP_WEBHOOK_SECRET` (Factory). Body `{ "deliveryId", "packageId", "status" }`.

A registered or deployed package is a record: **UNIO MCP does not execute agents.**

## Configuration
Factory: `UNIO_MCP_URL`, `UNIO_MCP_TOKEN`, `UNIO_MCP_SIGNING_KEY` (32+), `UNIO_MCP_WEBHOOK_SECRET` (32+), `UNIO_MCP_ORGANISATION_ID` (the one Factory organisation allowed to use the token).
UNIO: `AGENT_PACKAGE_SIGNING_KEY`, `AGENT_WEBHOOK_URL`, `AGENT_WEBHOOK_SECRET`.
