import { useState } from "react";
import { ArrowCounterClockwise, Code as CodeIcon, FileText, FlowArrow, FloppyDisk, Play, Plus } from "@phosphor-icons/react";
import { Designer, NodeConfig } from "./Designer";
import { Code } from "./Editor";
import { Console } from "./Console";
import { Playground, RunDetail, useRuns } from "./Runs";
import { useProject } from "../project";
import { Button, ErrorText, Status, Tab, Tabs, TabsContent, TabsList, ask, cn } from "../components/ui";

export function Workspace({ projectId }: { projectId: string }) {
  const project = useProject(projectId);
  const runs = useRuns(projectId);
  const [tab, setTab] = useState("designer");
  const [path, setPath] = useState("instructions/system.md");
  const [node, setNode] = useState<string | null>(null);
  const { files, spec, validation } = project;
  const last = runs.data?.find((r) => r.kind !== "builder");

  const newFile = async () => {
    const answer = await ask({ title: "New file", confirm: "Create", fields: [{ name: "path", label: "Path, for example datasets/cases.jsonl" }] });
    const name = answer?.path.trim();
    if (name && !(name in files)) { project.edit(name, ""); setPath(name); setTab("editor"); }
  };

  const folders = Object.keys(files).sort().reduce<Record<string, string[]>>((all, file) => {
    const folder = file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : "";
    (all[folder] ??= []).push(file);
    return all;
  }, {});

  return (
    <Tabs value={tab} onValueChange={setTab} className="grid h-full min-w-[900px]" style={{ gridTemplateColumns: "224px minmax(0,1fr) 296px", gridTemplateRows: "auto minmax(0,1fr) 208px" }}>
      <div className="col-span-3 flex items-center gap-3 border-b border-line bg-panel px-3 py-1">
        <TabsList label="Workspace view" className="border-0"><Tab value="designer"><FlowArrow size={16} />Designer</Tab><Tab value="editor"><CodeIcon size={16} />Editor</Tab><Tab value="playground"><Play size={16} />Playground</Tab></TabsList>
        <span className="ml-auto muted">
          <span className="text-ink font-semibold">{spec?.identity.name}</span> v{spec?.identity.version}
          {project.branch !== "main" && <> · branch {project.branch}</>}{validation?.stage && <> · {validation.stage}</>}
        </span>
        <Button disabled={!project.dirty.length} onClick={project.discard}><ArrowCounterClockwise size={15} />Discard</Button>
        <Button variant="primary" disabled={!project.dirty.length || project.save.isPending} onClick={() => project.save.mutate()}><FloppyDisk size={16} />Save {project.dirty.length || ""}</Button>
      </div>

      <aside className="overflow-auto border-r border-line bg-panel p-2">
        <div className="mb-1 flex items-center justify-between"><h2 className="pl-1 font-semibold">Explorer</h2><Button size="sm" variant="ghost" aria-label="New file" title="New file" onClick={newFile}><Plus size={15} /></Button></div>
        {Object.entries(folders).map(([folder, list]) => (
          <div key={folder} className="mb-1">
            {folder && <p className="muted truncate px-1 text-xs">{folder}/</p>}
            {list.map((f) => (
              <button key={f} aria-label={`${f}${project.dirty.includes(f) ? " ●" : ""}`} title={f}
                className={cn("flex w-full cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-left", folder && "pl-4", f === path && tab === "editor" ? "bg-accent-soft text-accent" : "hover:bg-raised")}
                onClick={() => { setPath(f); setTab("editor"); }}>
                <FileText size={15} className="muted flex-none" /><span className="truncate">{f.slice(folder ? folder.length + 1 : 0)}</span>{project.dirty.includes(f) && <span className="text-warn"> ●</span>}
              </button>
            ))}
          </div>
        ))}
      </aside>

      <main className="flex min-h-0 flex-col overflow-hidden">
        <ErrorText error={project.error ?? project.save.error} />
        {project.loading ? <p className="p-4 muted">Loading files…</p> : <>
          <TabsContent value="designer" className="min-h-0 flex-1"><Designer project={project} onSelect={setNode} /></TabsContent>
          <TabsContent value="editor" className="min-h-0 flex-1"><Code path={path} value={files[path] ?? ""} onChange={(v) => project.edit(path, v)} /></TabsContent>
          <TabsContent value="playground" className="min-h-0 flex-1 overflow-auto p-3"><Playground projectId={projectId} dirty={project.dirty.length > 0} /></TabsContent>
        </>}
      </main>

      <aside className="overflow-auto border-l border-line bg-panel p-3">
        <h2 className="mb-3 font-semibold">Properties</h2>
        {node ? <NodeConfig project={project} id={node} /> : spec && (
          <dl className="[&_dt]:muted [&_dt]:text-xs [&_dt]:font-medium [&_dd]:mb-3 [&_dd]:border-b [&_dd]:border-line [&_dd]:pb-3 [&_dd:last-child]:border-0">
            <dt>Purpose</dt><dd>{spec.identity.purpose || "Not stated"}</dd>
            <dt>Model</dt><dd>{spec.intelligence.provider} / {spec.intelligence.model}</dd>
            <dt>Tools</dt><dd>{spec.tools.map((t) => t.name).join(", ") || "none"}</dd>
            <dt>Team</dt><dd>{spec.team.map((m) => m.name).join(", ") || "single agent"}</dd>
          </dl>
        )}
      </aside>

      <Tabs defaultValue="validation" className="col-span-3 flex min-h-0 flex-col border-t border-line bg-panel">
        <TabsList label="Output" className="px-2">
          <Tab value="validation">Diagnostics ({validation?.issues.length ?? 0})</Tab>
          <Tab value="log">Execution log</Tab>
          <Tab value="console">Console</Tab>
        </TabsList>
        <TabsContent value="validation" className="min-h-0 flex-1 overflow-auto p-3">
          {validation?.issues.length ? validation.issues.map((i, n) => <p key={n}><Status value={i.severity} /> <code>{i.path}</code> {i.message}</p>) : <p className="text-ok">No problems found.</p>}
        </TabsContent>
        <TabsContent value="log" className="min-h-0 flex-1 overflow-auto p-3">
          {last ? <RunDetail id={last.id} /> : <p className="muted">No runs yet. Run the agent from the playground.</p>}
        </TabsContent>
        <TabsContent value="console" forceMount className="min-h-0 flex-1 data-[state=inactive]:hidden"><Console project={project} projectId={projectId} /></TabsContent>
      </Tabs>
    </Tabs>
  );
}
