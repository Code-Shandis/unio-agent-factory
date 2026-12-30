import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { MagicWand } from "@phosphor-icons/react";
import { api } from "../api";
import { Button, Card, Empty, ErrorText, Field, Page, Status } from "../components/ui";
import { useProject } from "../project";
import { Diff } from "./Editor";
import { RunDetail, useRuns } from "./Runs";
import { Diagnostics, SaveBar } from "./shared";

type P = { projectId: string };

const IDEAS = ["Add persistent memory", "Require approval before writes", "Create a reviewer sub-agent"];

export function Builder({ projectId }: P) {
  const client = useQueryClient();
  const [instruction, setInstruction] = useState("");
  const runs = useRuns(projectId);
  const building = runs.data?.find((r) => r.kind === "builder");
  const proposals = useQuery({
    queryKey: ["proposals", projectId, building?.status],
    queryFn: () => api<any[]>(`/projects/${projectId}/proposals`),
  });
  const ask = useMutation({
    mutationFn: () => api(`/projects/${projectId}/proposals`, "POST", { instruction }),
    onSuccess: () => { setInstruction(""); client.invalidateQueries({ queryKey: ["runs", projectId] }); },
  });
  const decide = useMutation({
    mutationFn: ({ id, verb }: { id: string; verb: string }) => api(`/proposals/${id}/${verb}`, "POST", {}),
    onSuccess: () => client.invalidateQueries(),
  });
  return (
    <Page title="Agent builder" hint="Describe a change. You get a diff to review; nothing changes until you apply it, and every apply can be restored.">
      <Card>
        <textarea className="field" rows={5} value={instruction} onChange={(e) => setInstruction(e.target.value)}
          placeholder="Describe the agent, or a change: add persistent memory, require approval before writes, create a reviewer sub-agent…" />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="primary" disabled={!instruction.trim() || ask.isPending} onClick={() => ask.mutate()}><MagicWand size={16} />Propose changes</Button>
          <span className="muted ml-2">Try:</span>
          {IDEAS.map((idea) => <Button key={idea} size="sm" className="rounded-full font-medium" onClick={() => setInstruction(idea)}>{idea}</Button>)}
        </div>
        <ErrorText error={ask.error ?? decide.error ?? proposals.error} />
        {building && building.status !== "succeeded" && <p className="mt-2">Builder run: <Status value={building.status} /></p>}
        {building?.status === "failed" && <RunDetail id={building.id} />}
      </Card>
      {proposals.data?.map((p) => (
        <Card key={p.id} title={p.summary || "Proposal"} actions={p.status === "pending" ? <>
          <Button variant="primary" onClick={() => decide.mutate({ id: p.id, verb: "apply" })}>Apply</Button>
          <Button onClick={() => decide.mutate({ id: p.id, verb: "reject" })}>Reject</Button></> : <Status value={p.status} />}>
          {p.issues.map((i: any, n: number) => <p key={n}><Status value={i.severity} /> {i.message}</p>)}
          {p.status === "pending" && p.changes.map((c: any) => (
            <div key={c.path}><code>{c.path}</code>{c.after === null && " (deleted)"}<Diff path={c.path} before={c.before ?? ""} after={c.after ?? ""} /></div>
          ))}
        </Card>
      ))}
    </Page>
  );
}

export function Skills({ projectId }: P) {
  const project = useProject(projectId);
  const [name, setName] = useState("");
  const add = () => {
    project.edit(`skills/${name}/SKILL.md`, `---\nname: ${name}\ndescription: Say what this skill does and when to use it.\n---\n\n# ${name}\n\nSteps.\n`);
    project.setSpec((s) => { s.skills = [...new Set([...s.skills, name])]; });
    setName("");
  };
  return (
    <Page title="Skills" hint="Reusable instructions in SKILL.md files, loaded by the agent when relevant." actions={<SaveBar project={project} />}>
      <Diagnostics project={project} />
      <Card title="Add a skill">
        <div className="flex gap-2"><input className="field" placeholder="skill-name" value={name} onChange={(e) => setName(e.target.value)} /><Button disabled={!/^[a-z0-9-]+$/.test(name)} onClick={add}>Add skill</Button></div>
      </Card>
      {project.spec?.skills.map((s) => (
        <Card key={s} title={s} actions={<Button size="sm" onClick={() => project.setSpec((x) => { x.skills = x.skills.filter((v) => v !== s); })}>Detach</Button>}>
          <textarea className="field font-mono" rows={10} value={project.files[`skills/${s}/SKILL.md`] ?? ""} onChange={(e) => project.edit(`skills/${s}/SKILL.md`, e.target.value)} />
        </Card>
      ))}
    </Page>
  );
}

const BUILTINS: [string, string][] = [
  ["current_time", "The current date and time"], ["knowledge_search", "Search attached and indexed knowledge"], ["memory_save", "Remember facts between runs"],
  ["board_write", "Post to the team's shared board"], ["board_read", "Read the shared board"], ["send_message", "Message another team member"], ["read_messages", "Read messages sent to this agent"],
];
const CODE_TEMPLATE = `// The sandbox calls this with the model's input. It has no network and no file system.\nexport default async function run(input) {\n  return { received: input };\n}\n`;

export function Tools({ projectId }: P) {
  const project = useProject(projectId);
  const { spec, setSpec } = project;
  const [name, setName] = useState("");
  if (!spec) return null;
  const addCode = () => {
    project.edit(`tools/${name}.js`, CODE_TEMPLATE);
    setSpec((s) => { s.tools.push({ name, kind: "code", source: `tools/${name}.js`, description: `Describe what ${name} does.`, inputSchema: { type: "object", properties: {} }, approval: "always" }); });
    setName("");
  };
  return (
    <Page title="Tools" hint="What the agent is allowed to do, and which calls need a person first." actions={<SaveBar project={project} />}>
      <Diagnostics project={project} />
      <Card title="Assigned tools">
        {!spec.tools.length && <Empty>No tools assigned. Add a built-in tool, a code tool, or assign one from an MCP server.</Empty>}
        {!!spec.tools.length && <table className="table">
          <thead><tr><th>Tool</th><th>Source</th><th>Approval</th><th /></tr></thead>
          <tbody>{spec.tools.map((t) => (
            <tr key={t.name}>
              <td className="font-medium">{t.name}</td><td className="muted">{t.kind}{t.server && ` · ${t.server}`}{t.source && ` · ${t.source}`}</td>
              <td><label><input type="checkbox" checked={t.approval === "always"} onChange={(e) => setSpec((s) => { s.tools.find((x) => x.name === t.name)!.approval = e.target.checked ? "always" : "never"; })} /> ask first</label></td>
              <td className="text-right"><Button size="sm" onClick={() => setSpec((s) => { s.tools = s.tools.filter((x) => x.name !== t.name); })}>Remove</Button></td>
            </tr>
          ))}</tbody>
        </table>}
      </Card>
      <Card title="Built-in tools">
        {BUILTINS.filter(([b]) => !spec.tools.some((t) => t.name === b)).map(([b, about]) => (
          <div key={b} className="flex items-center gap-3 py-0.5">
            <Button size="sm" className="w-36 justify-start" onClick={() => setSpec((s) => {
              s.tools.push({ name: b, kind: "builtin" });
              if (b === "memory_save") s.memory = { ...s.memory, persistent: true };
            })}>+ {b}</Button><span className="muted">{about}</span>
          </div>
        ))}
      </Card>
      <Card title="Code tools">
        <p className="muted mb-2">JavaScript run in an isolated sandbox. Edit the file, description and input schema in the designer.</p>
        <div className="flex gap-2"><input className="field !w-64" placeholder="tool_name" value={name} onChange={(e) => setName(e.target.value)} /><Button disabled={!/^[A-Za-z0-9_-]{1,64}$/.test(name) || spec.tools.some((t) => t.name === name)} onClick={addCode}>Add code tool</Button></div>
        {spec.tools.filter((t) => t.kind === "code").map((t) => (
          <Field key={t.name} label={t.source ?? t.name} className="mt-3">
            <textarea className="field font-mono" rows={8} spellCheck={false} value={project.files[t.source ?? ""] ?? ""} onChange={(e) => project.edit(t.source!, e.target.value)} />
          </Field>
        ))}
      </Card>
    </Page>
  );
}

export function Mcp({ projectId }: P) {
  const project = useProject(projectId);
  const { spec, setSpec } = project;
  const empty = { name: "", transport: "http", url: "", command: "", credentialRef: "" };
  const [form, setForm] = useState(empty);
  const discover = useMutation({ mutationFn: (server: string) => api<{ tools: any[] }>(`/projects/${projectId}/discover`, "POST", { server }).then((r) => ({ server, ...r })) });
  const unio = useQuery({ queryKey: ["unio-servers"], queryFn: () => api<any>("/integrations/unio/servers"), retry: false });
  if (!spec) return null;
  const stdio = form.transport === "stdio";
  const add = () => {
    setSpec((s) => {
      s.mcpServers.push({ name: form.name, ...(stdio ? { transport: "stdio" as const, command: form.command } : { url: form.url }), ...(form.credentialRef && { credentialRef: form.credentialRef }) });
    });
    setForm(empty);
  };
  return (
    <Page title="MCP integrations" hint="Connect servers, see what they offer, and assign only the tools the agent needs." actions={<SaveBar project={project} />}>
      <Diagnostics project={project} />
      <Card title="Servers">
        {spec.mcpServers.map((s) => (
          <div key={s.name} className="flex items-center gap-3 border-b border-line py-1.5">
            <b>{s.name}</b><span className="muted truncate">{s.transport === "stdio" ? `stdio · ${s.command}` : s.url}</span>
            <Button size="sm" className="ml-auto" disabled={project.dirty.length > 0} title={project.dirty.length ? "Save first" : undefined} onClick={() => discover.mutate(s.name)}>Discover tools</Button>
          </div>
        ))}
        <div className="mt-3 flex flex-wrap gap-2">
          <input className="field !w-40" aria-label="Server name" placeholder="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <select className="field !w-24" aria-label="Transport" value={form.transport} onChange={(e) => setForm({ ...form, transport: e.target.value })}><option>http</option><option>stdio</option></select>
          {stdio
            ? <input className="field !w-64" placeholder="command allowed by the operator" value={form.command} onChange={(e) => setForm({ ...form, command: e.target.value })} />
            : <input className="field !w-64" placeholder="https://host/mcp" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />}
          <input className="field !w-56" placeholder="env:NAME or vault:NAME (optional)" value={form.credentialRef} onChange={(e) => setForm({ ...form, credentialRef: e.target.value })} />
          <Button disabled={!form.name || !(stdio ? form.command : form.url)} onClick={add}>Add server</Button>
        </div>
        <ErrorText error={discover.error} />
      </Card>
      {discover.data && (
        <Card title={`Tools offered by ${discover.data.server}`}>
          {discover.data.tools.map((t) => (
            <div key={t.name} className="flex items-center gap-3 py-0.5"><Button size="sm" disabled={spec.tools.some((x) => x.name === t.name)}
              onClick={() => setSpec((s) => { s.tools.push({ name: t.name, kind: "mcp", server: discover.data.server, approval: "always" }); })}>Assign</Button>
              <b>{t.name}</b><span className="muted">{t.description}</span></div>
          ))}
        </Card>
      )}
      <Card title="UNIO MCP registry">
        <ErrorText error={unio.error} />
        {unio.data?.items.filter((s: any) => s.endpoint).map((s: any) => (
          <div key={s.id} className="flex items-center gap-3 py-0.5">
            <Button size="sm" onClick={() => setSpec((x) => { x.mcpServers.push({ name: s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), url: s.endpoint }); })}>Use</Button>
            <b>{s.name}</b><span className="muted">{s.endpoint}</span>
          </div>
        ))}
      </Card>
    </Page>
  );
}

export function Models({ projectId }: P) {
  const project = useProject(projectId);
  const { spec, setSpec } = project;
  if (!spec) return null;
  const set = (key: string, value: unknown) => setSpec((s) => { if (value === "") delete s.intelligence[key]; else s.intelligence[key] = value; });
  const select = (key: string, label: string, options: string[], hint?: string) => (
    <Field label={label} hint={hint}><select className="field" value={(spec.intelligence[key] as string) ?? ""} onChange={(e) => set(key, e.target.value)}>
      {options.map((p) => <option key={p} value={p}>{p || "default"}</option>)}</select></Field>
  );
  const number = (key: string, label: string, hint?: string) => (
    <Field label={label} hint={hint}><input className="field" type="number" value={(spec.intelligence[key] as number) ?? ""} onChange={(e) => set(key, e.target.value === "" ? "" : Number(e.target.value))} /></Field>
  );
  return (
    <Page title="Model and limits" hint="Provider keys are configured on the runtime, never in a project." actions={<SaveBar project={project} />}>
      <Diagnostics project={project} />
      <Card title="Model">
        <div className="grid grid-cols-2 gap-x-4">
          {select("provider", "Provider", ["anthropic", "openai", "azure_openai", "gemini", "openai_compatible", "scripted"])}
          <Field label="Model identifier"><input className="field" value={spec.intelligence.model} onChange={(e) => set("model", e.target.value)} /></Field>
          {select("effort", "Effort", ["", "low", "medium", "high", "xhigh", "max"])}
          {select("strategy", "Strategy", ["", "single", "tool_loop", "plan_execute", "reflect"], "How the agent works: one call, a tool loop, plan first, or self-review.")}
          {number("maxOutputTokens", "Max output tokens")}
          {number("summarizeAfterTokens", "Summarise history after (tokens)", "At least 1000. Empty keeps the full history.")}
        </div>
      </Card>
      <Card title="Execution limits">
        <div className="grid grid-cols-2 gap-x-4">
          {["maxSteps", "maxTotalTokens", "maxCostUsd", "timeoutSeconds", "maxDelegationDepth", "maxParallelAgents", "maxAgentRuns"].map((k) => (
            <Field key={k} label={k}><input className="field" type="number" value={spec.limits[k] ?? ""} onChange={(e) => setSpec((s) => { if (e.target.value === "") delete s.limits[k]; else s.limits[k] = Number(e.target.value); })} /></Field>
          ))}
        </div>
      </Card>
    </Page>
  );
}
