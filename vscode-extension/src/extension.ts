import { homedir } from "node:os";
import * as vscode from "vscode";
import { FactoryClient, operations, type ProjectSummary } from "../../mcp-server/src/client";
import { safeWorkspacePath, userProfilePath } from "./paths";

const TOKEN = "unio.token";

export async function activate(context: vscode.ExtensionContext) {
  const log = vscode.window.createOutputChannel("UNIO Agent Factory", { log: true });
  const diagnostics = vscode.languages.createDiagnosticCollection("unio");
  const changed = new vscode.EventEmitter<void>();
  const serversChanged = new vscode.EventEmitter<void>();
  context.subscriptions.push(log, diagnostics);

  const url = () => vscode.workspace.getConfiguration("unio").get<string>("factoryUrl")!;
  const client = async () => {
    const token = await context.secrets.get(TOKEN);
    if (!token) throw new Error("Not signed in. Run 'UNIO: Sign In'.");
    return new FactoryClient(url(), token);
  };

  const tree: vscode.TreeDataProvider<ProjectSummary> = {
    onDidChangeTreeData: changed.event,
    getChildren: async (parent) => {
      if (parent || !(await context.secrets.get(TOKEN))) return [];
      try { return await (await client()).projects(); }
      catch (e: any) { log.error(e.message); void vscode.window.showErrorMessage(`UNIO: ${e.message}`); return []; }
    },
    getTreeItem: (p) => {
      const item = new vscode.TreeItem(p.name);
      item.description = p.stage;
      item.contextValue = "agent";
      item.iconPath = new vscode.ThemeIcon("hubot");
      return item;
    },
  };
  context.subscriptions.push(vscode.window.registerTreeDataProvider("unio.agents", tree));

  const command = (name: string, run: (project?: ProjectSummary) => Promise<unknown>) =>
    context.subscriptions.push(vscode.commands.registerCommand(name, async (project?: ProjectSummary) => {
      try { await run(project); }
      catch (e: any) { log.error(e.message); void vscode.window.showErrorMessage(`UNIO: ${e.message}`); }
    }));

  const pick = async (project?: ProjectSummary) =>
    project ?? (await vscode.window.showQuickPick((await (await client()).projects()).map((p) => ({ label: p.name, description: p.stage, p })), { placeHolder: "Agent" }))?.p;

  const root = () => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) throw new Error("Open a folder first.");
    return folder.uri;
  };

  /** Writes files below the workspace or another base, asking before anything existing is replaced. */
  const write = async (files: Record<string, string>, prefix = "", base = root()) => {
    const targets = Object.entries(files).map(([path, content]) => ({ uri: vscode.Uri.joinPath(base, safeWorkspacePath(prefix + path)), content }));
    const existing: string[] = [];
    for (const t of targets) {
      const current = await vscode.workspace.fs.readFile(t.uri).then((b) => Buffer.from(b).toString("utf8"), () => undefined);
      if (current !== undefined && current !== t.content) existing.push(vscode.workspace.asRelativePath(t.uri));
    }
    if (existing.length && (await vscode.window.showWarningMessage(`Overwrite ${existing.length} file(s)?`, { modal: true, detail: existing.join("\n") }, "Overwrite")) !== "Overwrite") return false;
    for (const t of targets) await vscode.workspace.fs.writeFile(t.uri, Buffer.from(t.content, "utf8"));
    return true;
  };

  command("unio.signIn", async () => {
    const email = await vscode.window.showInputBox({ prompt: `Email for ${url()}`, ignoreFocusOut: true });
    const password = email && (await vscode.window.showInputBox({ prompt: "Password", password: true, ignoreFocusOut: true }));
    if (!email || !password) return;
    const anonymous = new FactoryClient(url(), "");
    const session = await anonymous.request<{ accessToken: string }>("/auth/login", "POST", { email, password });
    await context.secrets.store(TOKEN, session.accessToken);
    changed.fire(); serversChanged.fire();
  });
  command("unio.signOut", async () => { await context.secrets.delete(TOKEN); changed.fire(); serversChanged.fire(); });
  command("unio.refresh", async () => changed.fire());
  command("unio.create", async () => {
    const name = await vscode.window.showInputBox({ prompt: "Agent name (lowercase-with-hyphens)" });
    const description = name && (await vscode.window.showInputBox({ prompt: "What should it do?" }));
    if (!name || !description) return;
    await (await client()).create(name, description);
    changed.fire();
  });
  command("unio.pull", async (p) => {
    const project = await pick(p);
    if (!project) return;
    const { files } = await (await client()).export(project.id, "vscode");
    if (await write(files)) void vscode.window.showInformationMessage(`${project.name} added. Select it in the Chat agent picker.`);
  });
  command("unio.installForUser", async (p) => {
    const project = await pick(p);
    if (!project) return;
    const { files } = await (await client()).export(project.id, "vscode");
    const own = Object.entries(files).flatMap(([path, content]) => {
      const target = userProfilePath(path);
      return target ? [[target, content as string]] : [];
    });
    const home = vscode.Uri.joinPath(vscode.Uri.file(homedir()), ".copilot");
    if ((await vscode.window.showWarningMessage(`Install ${project.name} for all your workspaces?`, { modal: true, detail: `${own.length} file(s) are written below ${home.fsPath}. MCP server settings are not included.` }, "Install")) !== "Install") return;
    if (await write(Object.fromEntries(own), "", home)) void vscode.window.showInformationMessage(`${project.name} installed. Select it in the Chat agent picker.`);
  });
  command("unio.pullProject", async (p) => {
    const project = await pick(p);
    if (!project) return;
    const files = await (await client()).files(project.id);
    await write(Object.fromEntries(files.map((f) => [f.path, f.content])), `agents/${project.name}/`);
    await context.workspaceState.update(`unio.base.${project.name}`, Object.fromEntries(files.map((f) => [f.path, f.revision])));
  });
  command("unio.pushProject", async () => {
    const editor = vscode.window.activeTextEditor;
    const match = editor && /^agents\/([a-z0-9-]+)\/(.+)$/.exec(vscode.workspace.asRelativePath(editor.document.uri, false));
    if (!match) throw new Error("Open a file below agents/<name>/ first.");
    const [, name, path] = match;
    const factory = await client();
    const project = await factory.project(name);
    const revisions = context.workspaceState.get<Record<string, number>>(`unio.base.${name}`) ?? {};
    // The revision we downloaded is sent back, so a colleague's newer change is never overwritten.
    const saved: any = await factory.request(`/projects/${project.id}/files`, "PUT", { path, content: editor.document.getText(), revision: revisions[path] });
    await context.workspaceState.update(`unio.base.${name}`, { ...revisions, [path]: saved.revision });
    void vscode.window.showInformationMessage(`Uploaded ${path}.`);
  });
  command("unio.validate", async (p) => {
    const project = await pick(p);
    if (!project) return;
    const result: any = await (await client()).validation(project.id);
    diagnostics.clear();
    log.info(`${project.name}: ${result.stage}, ${result.issues.length} issue(s)`);
    for (const i of result.issues) log.warn(`${i.severity} ${i.path}: ${i.message}`);
    if (vscode.workspace.workspaceFolders) {
      const uri = vscode.Uri.joinPath(root(), "agents", project.name, "agent.json");
      diagnostics.set(uri, result.issues.map((i: any) => new vscode.Diagnostic(new vscode.Range(0, 0, 0, 1), `${i.path}: ${i.message}`,
        i.severity === "error" ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning)));
    }
    void vscode.window.showInformationMessage(`${project.name}: ${result.issues.length ? `${result.issues.length} issue(s), see output` : "valid"}.`);
    if (result.issues.length) log.show();
  });
  command("unio.test", async (p) => {
    const project = await pick(p);
    if (!project) return;
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Testing ${project.name}`, cancellable: true }, async (_progress, cancel) => {
      const abort = new AbortController();
      cancel.onCancellationRequested(() => abort.abort());
      const run: any = await (await client()).run(project.id, "test", "", abort.signal);
      for (const r of run.result.results ?? []) log.info(`${r.passed ? "PASS" : "FAIL"} ${r.name}${r.error ? `: ${r.error}` : ""}`);
      if (run.result.error) log.error(run.result.error);
      log.show();
    });
    changed.fire();
  });
  command("unio.build", async (p) => {
    const project = await pick(p);
    if (!project) return;
    const release: any = await (await client()).build(project.id);
    void vscode.window.showInformationMessage(`Built ${project.name} ${release.agentVersion}. An administrator must approve it before publishing.`);
    changed.fire();
  });
  command("unio.publish", async (p) => {
    const project = await pick(p);
    if (!project) return;
    if ((await vscode.window.showWarningMessage(`Publish ${project.name} to UNIO MCP?`, { modal: true }, "Publish")) !== "Publish") return;
    const op = operations.find((o) => o.name === "unio_publish_agent")!;
    await op.run(await client(), { agent: project.id });
    void vscode.window.showInformationMessage("Publication requested. See the Factory for its status.");
  });

  for (const op of operations) {
    context.subscriptions.push(vscode.lm.registerTool<Record<string, string>>(op.name, {
      prepareInvocation: ({ input }) => ({
        invocationMessage: `UNIO: ${op.name.replace("unio_", "").replaceAll("_", " ")}`,
        ...(op.confirm && { confirmationMessages: { title: "UNIO Agent Factory", message: op.confirm(input) } }),
      }),
      invoke: async ({ input }, token) => {
        const abort = new AbortController();
        token.onCancellationRequested(() => abort.abort());
        const value = await op.run(await client(), input, abort.signal);
        return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(JSON.stringify(value))]);
      },
    }));
  }

  context.subscriptions.push(vscode.lm.registerMcpServerDefinitionProvider("unio.factory", {
    onDidChangeMcpServerDefinitions: serversChanged.event,
    provideMcpServerDefinitions: async () => {
      const token = await context.secrets.get(TOKEN);
      if (!token) return [];
      return [new vscode.McpStdioServerDefinition("UNIO Agent Factory", process.execPath,
        [context.asAbsolutePath("dist/mcp-server.mjs")], { UNIO_FACTORY_URL: url(), UNIO_FACTORY_TOKEN: token, ELECTRON_RUN_AS_NODE: "1" }, "0.1.0")];
    },
  }));
}

export function deactivate() {}
