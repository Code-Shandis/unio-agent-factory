const assert = require("node:assert/strict");
const vscode = require("vscode");

exports.run = async function () {
  const extension = vscode.extensions.getExtension("unio.unio-agent-factory");
  assert.ok(extension, "extension is discovered");
  await extension.activate();

  const commands = await vscode.commands.getCommands(true);
  for (const c of extension.packageJSON.contributes.commands) assert.ok(commands.includes(c.command), c.command);

  const tools = vscode.lm.tools.filter((t) => t.name.startsWith("unio_"));
  assert.equal(tools.length, extension.packageJSON.contributes.languageModelTools.length, "all tools are registered");
  console.log(`UNIO extension: ${tools.length} language model tools registered.`);

  // Signed out, a tool call must fail with an actionable message rather than do anything.
  await assert.rejects(
    async () => vscode.lm.invokeTool("unio_list_agents", { input: {}, toolInvocationToken: undefined }),
    /Sign In/);
};
