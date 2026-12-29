# Security Policy

UNIO Agent Factory runs AI agents, custom tool code and outbound connections, so we take security reports seriously.

## Reporting a vulnerability
**Do not open a public issue.** Use GitHub's private vulnerability reporting ("Security" tab, "Report a vulnerability").
Include the affected commit, steps to reproduce and the impact. This is a volunteer project with no guaranteed response time.

## Supported versions
The project is pre-1.0. Only the `main` branch receives security fixes.

## Scope notes
Known limitations are listed in [docs/security](docs/security/README.md). No penetration test has been done.
High-value areas: organisation and project access control, the custom code sandbox, the SSRF guard, secret handling,
git integration and release signing.

## Hardening before you expose it
- Set `ALLOW_REGISTRATION=false` and use long random secrets.
- Put TLS in front of the Studio; it binds to 127.0.0.1 by default.
- Keep `UNIO_ALLOW_PRIVATE_MCP` and `UNIO_ALLOW_PRIVATE_SOURCES` set to `false`.
- `compose.dev-services.yml` and `dev/realm.json` contain development-only credentials. Never use them outside your machine.
