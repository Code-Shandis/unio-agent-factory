# Implementation checklist
`[x]` built and verified, `[~]` built, partly or not verified, `[ ]` not built. Last verified 2026-12-30.

## Phase 1 foundation
- [x] Repository, Rails 8.1 API, React studio, PostgreSQL, Redis, Sidekiq, Docker Compose
- [x] Email/password auth, organisations, roles; architecture documents
- [x] OIDC sign-in with PKCE (tested against Keycloak)

## Phase 2 specification
- [x] Canonical spec, validation, secret scan, versions, rollback, optimistic locking

## Phase 3 studio
- [x] Canvas that edits agent.json (add, connect, delete driven in a browser), Monaco editor with agent.json completion, explorer, config panels, diagnostics, version diff
- [x] Studio console (studio commands only, not a system shell), breakpoints, pause and resume, live trace streaming
- [x] shadcn/ui-style components, redesigned layout, dark and light themes
- [x] Visual refresh: icon navigation that collapses on narrow windows, coloured canvas node kinds, template and project cards, guided empty states (browser test passes)
- [~] AI builder: proposal, diff, apply and restore tested with the scripted provider; a proposal from a real model was produced through the local Claude Code bridge, but not applied

## Phase 4 intelligence
- [~] Anthropic and OpenAI-compatible (OpenAI, Azure, Gemini, local) adapters: **no live call made**
- [~] Local Claude Code CLI bridge (personal use): a tool loop and a builder proposal run live; no automated test
- [x] Tool loop, MCP over Streamable HTTP and allow-listed STDIO, custom code tools in a sandbox, approvals, limits
- [x] Planning strategies, reflection, context summarisation, episodic and semantic memory, pgvector knowledge search (tests use the built-in offline embedding)
- [x] Ingestion of text, PDF, repository, REST and read-only database sources (tests use local fixtures and the built-in embedding; no external embedding service tried)

## Phase 5 multi-agent
- [x] Delegation, depth and budget limits, DAG workflows with conditions and approval gates, shared board and agent messaging (runtime tests)
- [x] Multi-Agent Studio view (team, tools, delegation, workflow)

## Phase 6 VS Code
- [x] Extension builds, packages and loads in VS Code 1.151.1 with its commands and tools
- [x] Export of .agent.md, skills and plugin; user-level install; MCP server
- [ ] Selecting a generated agent in the native picker (needs a person signed in to Copilot)

## Phase 7 testing and debugging
- [x] Playground, suites, datasets, assertions, regression table, traces, redaction, cancel, approval, replay, pause
- [~] Judge-model and grounding assertions: tested with the scripted provider only

## Phase 8 UNIO MCP
- [x] Agent registry added to UNIO MCP (commit 86316c9); publish, production approval gate and status read-back run live
- [~] Status callbacks: verified on the Factory side with a stub, not sent by a live UNIO MCP
- [ ] UNIO MCP executing agents (not part of the registry)

## Phase 9 enterprise
- [x] Audit trail, release approval, reviews, teams, per-project access, branching and merge, shared templates, marketplace, OpenAPI document
- [x] Git push/pull (tested against a local repository, not a hosted one), Vault secrets (OpenBao)
- [x] Prometheus, Grafana, Loki, Tempo and OpenTelemetry overlay (traces, metrics and logs seen arriving)
- [x] Load test and access-control regression test
- [~] Helm chart (lint and render only, **never deployed to a cluster**), CI workflow (**never run**)
- [ ] Penetration test (needs an independent tester)
- [ ] Terraform (dropped by decision)
