import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api";
import { Button, Card, Empty, ErrorText, Field, Page, Status, ask } from "../components/ui";
import { useProject } from "../project";
import { Diagnostics, SaveBar, useAction } from "./shared";

const SUITE = "evaluations/evaluation-suite.json";
const slug = (name: string) => name.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const base64 = (file: File) => new Promise<string>((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1]);
  reader.readAsDataURL(file);
});

function IndexedSources({ projectId }: { projectId: string }) {
  const sources = useQuery({
    queryKey: ["knowledge", projectId],
    queryFn: () => api<any[]>(`/projects/${projectId}/knowledge`),
    refetchInterval: (q) => (q.state.data?.some((s) => ["queued", "indexing"].includes(s.status)) ? 1500 : false),
  });
  const act = useAction();
  const [kind, setKind] = useState("rest");
  const [form, setForm] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const input = (key: string, label: string, placeholder = "") => (
    <Field label={label}><input className="field" placeholder={placeholder} value={form[key] ?? ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></Field>
  );
  const add = async () => {
    const { name, ...config } = form;
    if (kind === "pdf" && file) config.content = await base64(file);
    act.mutate({ path: `/projects/${projectId}/knowledge`, body: { name, kind, config } }, { onSuccess: () => { setForm({}); setFile(null); } });
  };
  return (
    <Card title="Indexed sources">
      <p className="muted mb-2">Indexed on the server and searched by knowledge_search during a run.</p>
      {sources.data?.length === 0 && <Empty>No indexed sources yet.</Empty>}
      {!!sources.data?.length && <table className="table mb-3">
        <thead><tr><th>Name</th><th>Kind</th><th>Status</th><th>Chunks</th><th /></tr></thead>
        <tbody>{sources.data.map((s) => (
          <tr key={s.id}>
            <td className="font-medium">{s.name}</td><td>{s.kind}</td>
            <td><Status value={s.status} />{s.message && <p className="muted">{s.message}</p>}</td><td>{s.chunks}</td>
            <td className="text-right whitespace-nowrap">
              <Button size="sm" onClick={() => act.mutate({ path: `/projects/${projectId}/knowledge/${s.id}/refresh` })}>Re-index</Button>{" "}
              <Button size="sm" variant="danger" onClick={() => act.mutate({ path: `/projects/${projectId}/knowledge/${s.id}`, method: "DELETE" })}>Remove</Button>
            </td>
          </tr>
        ))}</tbody>
      </table>}
      <div className="grid grid-cols-2 gap-x-4">
        {input("name", "Name", "lowercase-with-hyphens")}
        <Field label="Kind"><select className="field" value={kind} onChange={(e) => { setKind(e.target.value); setForm({ name: form.name ?? "" }); }}>
          <option value="rest">rest (URL)</option><option value="text">text</option><option value="pdf">pdf</option><option value="repository">repository</option><option value="database">database</option>
        </select></Field>
        {(kind === "rest" || kind === "repository") && input("url", "URL", "https://")}
        {kind === "repository" && input("branch", "Branch", "main")}
        {kind === "repository" && input("directory", "Directory (optional)")}
        {kind === "database" && input("query", "Read-only query", "SELECT title, body FROM articles")}
        {(kind === "database" || kind === "rest" || kind === "repository") && input("credentialRef", kind === "database" ? "Connection string reference" : "Credential reference (optional)", "env:NAME or vault:NAME")}
        {kind === "text" && <Field label="Text" className="col-span-2"><textarea className="field" rows={4} value={form.content ?? ""} onChange={(e) => setForm({ ...form, content: e.target.value })} /></Field>}
        {kind === "pdf" && <Field label="PDF file (up to 6 MB)"><input type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>}
      </div>
      <Button disabled={!form.name || act.isPending || (kind === "pdf" && !file)} onClick={add}>Add source</Button>
      <ErrorText error={act.error ?? sources.error} />
    </Card>
  );
}

/** Datasets are JSON Lines files in the project; a suite case that names one runs once per line. */
function Datasets({ project }: { project: ReturnType<typeof useProject> }) {
  const names = Object.keys(project.files).filter((p) => p.startsWith("datasets/")).sort();
  const create = async () => {
    const answer = await ask({ title: "New dataset", confirm: "Create", fields: [{ name: "name", label: "Name (lowercase-with-hyphens)" }] });
    const name = slug(answer?.name ?? "");
    if (name) project.edit(`datasets/${name}.jsonl`, `{"input": "What is 2 + 2?", "expected": "4"}\n`);
  };
  const use = (path: string) => {
    let suite: any;
    try { suite = JSON.parse(project.files[SUITE] ?? '{"cases":[]}'); } catch { return; }
    suite.cases.push({ name: slug(path.slice("datasets/".length)), dataset: path, assertions: [{ type: "contains", value: "{{expected}}" }] });
    project.edit(SUITE, `${JSON.stringify(suite, null, 2)}\n`);
  };
  return (
    <Card title="Evaluation datasets" actions={<Button size="sm" onClick={create}>New dataset</Button>}>
      {!names.length && <Empty>No datasets. Each line is {'{"input": "…", "expected": "…"}'}.</Empty>}
      {names.map((path) => (
        <Field key={path} label={path}>
          <textarea className="field font-mono" rows={5} spellCheck={false} value={project.files[path]} onChange={(e) => project.edit(path, e.target.value)} />
          <Button size="sm" className="mt-1" disabled={project.files[SUITE]?.includes(`"${path}"`)} onClick={() => use(path)}>Add to evaluation suite</Button>
        </Field>
      ))}
    </Card>
  );
}

export function Memory({ projectId }: { projectId: string }) {
  const project = useProject(projectId);
  const memory = useQuery({ queryKey: ["memory", projectId], queryFn: () => api<any[]>(`/projects/${projectId}/memory`) });
  const act = useAction();
  const { spec, setSpec } = project;
  if (!spec) return null;
  const clear = async () => {
    if (await ask({ title: "Erase this agent's memory?", detail: "Everything it has remembered is deleted. This cannot be undone.", confirm: "Erase", danger: true })) {
      act.mutate({ path: `/projects/${projectId}/memory`, method: "DELETE" });
    }
  };
  return (
    <Page title="Memory and knowledge" hint="What the agent remembers, and what it can look up." actions={<SaveBar project={project} />}>
      <Diagnostics project={project} />
      <Card title="Persistent memory" actions={<Button size="sm" variant="danger" onClick={clear}>Clear</Button>}>
        <label className="block mb-2"><input type="checkbox" checked={spec.memory.persistent} onChange={(e) => setSpec((s) => { s.memory.persistent = e.target.checked; })} /> Enabled</label>
        <Field label="Retention (days)" className="!w-40"><input className="field" type="number" value={spec.memory.retentionDays} onChange={(e) => setSpec((s) => { s.memory.retentionDays = Number(e.target.value); })} /></Field>
        {memory.data?.length === 0 && <Empty>Nothing remembered yet.</Empty>}
        <ul>{memory.data?.map((m) => <li key={m.id}>{m.content} <span className="muted">until {new Date(m.expires_at).toLocaleDateString()}</span></li>)}</ul>
        <ErrorText error={memory.error ?? act.error} />
      </Card>
      <Card title="Project knowledge files">
        <p className="muted mb-2">Text and Markdown that travel with the agent package.</p>
        <input type="file" accept=".md,.txt" onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const name = slug(file.name);
          project.edit(`knowledge/${name}.md`, await file.text());
          setSpec((s) => {
            s.knowledge = [...s.knowledge.filter((k) => k.name !== name), { name, path: `knowledge/${name}.md` }];
            if (!s.tools.some((t) => t.name === "knowledge_search")) s.tools.push({ name: "knowledge_search", kind: "builtin" });
          });
        }} />
        <ul className="mt-2">{spec.knowledge.map((k) => <li key={k.name}>{k.name} <span className="muted">{k.path}</span></li>)}</ul>
      </Card>
      <IndexedSources projectId={projectId} />
      <Datasets project={project} />
    </Page>
  );
}
