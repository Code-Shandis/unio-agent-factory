// Launches the installed VS Code with the extension and runs test/suite.cjs inside it.
import { runTests } from "@vscode/test-electron";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const workspace = mkdtempSync(join(tmpdir(), "unio-vscode-"));
delete process.env.ELECTRON_RUN_AS_NODE;
await runTests({
  ...(process.env.VSCODE_PATH && { vscodeExecutablePath: process.env.VSCODE_PATH }),
  extensionDevelopmentPath: resolve("."),
  extensionTestsPath: resolve("test/suite.cjs"),
  launchArgs: [workspace, "--disable-extensions", "--disable-workspace-trust", `--user-data-dir=${mkdtempSync(join(tmpdir(), "unio-ud-"))}`],
});
