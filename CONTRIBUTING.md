# Contributing to UNIO Agent Factory

Please read this and the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to contribute
- Report bugs and request features with the issue templates.
- Pick up anything marked `[~]` or `[ ]` in [docs/CHECKLIST.md](docs/CHECKLIST.md); comment on an issue first for larger work.
- Improve docs, tests and accessibility.
- Security problems: see [SECURITY.md](SECURITY.md). Do not file them publicly.

## Development setup
You need Docker and Node 24. Ruby is optional: backend tests run in containers. Start the stack as described in the
[README](README.md#setup).

```sh
sh infrastructure/docker/test.sh                        # backend, packaging, adapter
cd agent-sdk && npm ci && npm test                      # agent runtime
cd frontend/unio-studio && npm ci && npm test && npm run build
STUDIO_URL=http://127.0.0.1:5180 npx playwright test    # in frontend/unio-studio, with the stack running
```
More in [docs/deployment](docs/deployment/README.md).

## Ground rules
1. **Tests with every change.** Bug fixes include a regression test. Organisation-owned data needs a cross-organisation test.
2. **Security first.** Never log or store secret values. Outbound calls to user-supplied URLs go through the egress guard.
3. **Be honest.** Do not tick a checklist item or claim a feature unless it is verified. No fake data in the UI.
4. **UI work** follows [frontend/unio-studio/DESIGN.md](frontend/unio-studio/DESIGN.md).

## Pull requests
Branch from `main`, keep changes focused, and use [Conventional Commits](https://www.conventionalcommits.org/).
By contributing you agree that your work is licensed under [Apache-2.0](LICENSE). Sign off commits with `git commit -s`
([Developer Certificate of Origin](https://developercertificate.org/)).
