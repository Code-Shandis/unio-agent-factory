import { expect, test } from "@playwright/test";

test("design, configure, save and run an agent", async ({ page }, info) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(`${m.text()} @ ${m.location().url}:${m.location().lineNumber}`));
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  const stamp = Date.now();

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Open source" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Source on GitHub" })).toHaveAttribute("href", /unio-agent-factory$/);
  await shot("landing");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("landing-narrow");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Create an organisation" }).click();
  await page.getByLabel("Organisation").fill("E2E");
  await page.getByLabel("Email").fill(`e2e-${stamp}@example.test`);
  await page.getByLabel(/Password/).fill("e2e-test-password-only");
  await page.getByRole("button", { name: "Create organisation", exact: true }).click();

  await page.getByRole("link", { name: "Agent Projects" }).click();
  await page.getByLabel("Name").fill(`e2e-${stamp}`);
  await page.getByRole("button", { name: "Create", exact: true }).click();

  // Visual designer renders the spec, and adding a node changes agent.json.
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  const before = await page.locator(".react-flow__node").count();
  await page.getByRole("button", { name: "+ specialist" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("reviewer");
  await page.getByRole("dialog").getByRole("button", { name: "Add" }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(before + 1);
  await shot("designer");

  // Dragging from a tool to a specialist grants it that tool; deleting the edge takes it away.
  await page.getByRole("button", { name: "+ tool" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("lookup");
  await page.getByRole("dialog").getByRole("button", { name: "Add" }).click();
  await page.locator(".react-flow__controls-fitview").click();
  const edges = await page.locator(".react-flow__edge").count();
  const handle = (id: string, kind: "source" | "target") => page.locator(`.react-flow__node[data-id="${id}"] .react-flow__handle.${kind}`);
  await handle("tool:lookup", "source").dragTo(handle("agent:reviewer", "target"));
  await expect(page.locator(".react-flow__edge")).toHaveCount(edges + 1);
  await page.locator(`.react-flow__edge[data-id="tool:lookup>agent:reviewer"]`).dispatchEvent("click");
  await page.keyboard.press("Delete");
  await expect(page.locator(".react-flow__edge")).toHaveCount(edges);
  // Remove the unbacked tool again: no MCP server offers it.
  await page.locator(`.react-flow__node[data-id="tool:lookup"]`).click();
  await page.keyboard.press("Delete");

  // The same unsaved draft is visible in the code editor.
  await page.getByRole("button", { name: "agent.json ●" }).click();
  await expect(page.locator(".monaco-editor .view-lines")).toContainText("schemaVersion");
  await shot("editor");

  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByRole("button", { name: /^Save/ })).toBeDisabled();

  // Switch to the scripted provider so no model key is needed, then run.
  await page.getByRole("link", { name: "Model Providers" }).click();
  await page.getByLabel("Provider").selectOption("scripted");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await page.getByRole("link", { name: "Agent Testing Lab" }).click();
  await page.getByPlaceholder("Message for the agent").fill("hello studio");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.locator("pre").first()).toHaveText("SCRIPTED: hello studio", { timeout: 30_000 });
  await shot("playground");

  // Breakpoint before the model request, then resume.
  await page.getByLabel("Breakpoints").fill("model");
  await page.getByPlaceholder("Message for the agent").fill("stop first");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await page.getByRole("button", { name: "Resume without breakpoints" }).click({ timeout: 30_000 });
  await expect(page.locator("pre").first()).toHaveText("SCRIPTED: stop first", { timeout: 30_000 });

  // Studio console.
  await page.getByRole("link", { name: "Visual Agent Designer" }).click();
  await page.getByRole("tab", { name: "Console" }).click();
  await page.getByLabel("Console command").fill("run from the console");
  await page.keyboard.press("Enter");
  await expect(page.getByText("SCRIPTED: from the console")).toBeVisible({ timeout: 30_000 });
  await shot("console");

  await page.getByRole("link", { name: "Multi-Agent Studio" }).click();
  await expect(page.getByRole("heading", { name: "Multi-agent studio" })).toBeVisible();
  await shot("team");

  await page.getByRole("link", { name: "Version Control" }).click();
  await expect(page.getByText("Initial version")).toBeVisible();
  for (const name of ["Studio Overview", "Agent Skills", "Tool Registry", "MCP Integrations", "Memory & Knowledge", "Agent Debugger", "Evaluations", "Build & Releases", "Deployment", "Agent Marketplace", "Teams & Access", "Settings", "Agent Builder"]) {
    await page.getByRole("link", { name, exact: true }).click();
    await expect(page.locator("main h1")).toBeVisible();
    await shot(name.toLowerCase().replace(/[^a-z]+/g, "-"));
  }
  await page.getByRole("button", { name: "Light theme" }).click();
  await page.getByRole("link", { name: "Visual Agent Designer" }).click();
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  await shot("designer-light");

  // The only expected console noise is UNIO MCP not being linked for this organisation.
  expect(errors.filter((e) => !e.includes("Failed to load resource"))).toEqual([]);
});
