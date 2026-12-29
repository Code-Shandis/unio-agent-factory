import assert from "node:assert/strict";
import { test } from "node:test";
import { safeWorkspacePath, userProfilePath } from "../src/paths.ts";

test("only agents and skills go to the user profile", () => {
  assert.equal(userProfilePath(".github/agents/a.agent.md"), "agents/a.agent.md");
  assert.equal(userProfilePath(".github/skills/review/SKILL.md"), "skills/review/SKILL.md");
  assert.equal(userProfilePath(".vscode/mcp.json"), null);
  assert.equal(userProfilePath(".github/workflows/x.yml"), null);
});

test("a server cannot write outside the target folder", () => {
  assert.throws(() => userProfilePath(".github/agents/../../.ssh/config"));
  assert.throws(() => safeWorkspacePath("/etc/passwd"));
});
