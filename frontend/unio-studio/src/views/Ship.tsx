import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, api, download } from "../api";
import { Button, Card, Empty, ErrorText, Field, Page, Status, ask } from "../components/ui";
import { useProject } from "../project";
import { useStore } from "../store";
import { Diff } from "./Editor";
import { useAction } from "./shared";

const confirmed = (title: string, confirm: string, detail?: string) => ask({ title, confirm, detail }).then(Boolean);

export function Releases({ projectId, deployment = false }: { projectId: string; deployment?: boolean }) {
  const releases = useQuery({ queryKey: ["releases", projectId], queryFn: () => api<any[]>(`/projects/${projectId}/releases`), refetchInterval: (q) => (q.state.data?.some((r) => r.status === "publishing") ? 1000 : false) });
  const act = useAction();
  const save = useMutation({ mutationFn: (target: string) => download(`/projects/${projectId}/export?target=${target}`, `agent-${target}.zip`) });
  const fetchPackage = useMutation({ mutationFn: (r: any) => download(`/releases/${r.id}/package`, `${r.agentVersion}.zip`) });
  const shown = releases.data?.filter((r) => !deployment || r.status === "published") ?? [];
  return (
    <Page title={deployment ? "Deployment" : "Build and releases"}
      hint={deployment ? "Releases published to UNIO MCP. Production deployment needs a second person's approval there." : "A release needs a valid project and a passing evaluation run of the same content."}
      actions={!deployment && <Button variant="primary" onClick={() => act.mutate({ path: `/projects/${projectId}/releases` })}>Build release</Button>}>
      <ErrorText error={act.error ?? releases.error ?? save.error ?? fetchPackage.error} />
      {!deployment && <Card title="Export the current files">
        <div className="flex flex-wrap gap-2">
          {[["vscode", "VS Code workspace files"], ["vscode-plugin", "VS Code agent plugin"], ["portable", "Portable package"], ["unio", "UNIO MCP package"]].map(([t, label]) => <Button key={t} onClick={() => save.mutate(t)}>{label}</Button>)}
        </div>
      </Card>}
      <Card title={deployment ? "Published releases" : "Releases"}>
        {!shown.length && <Empty>{deployment ? "Nothing is published yet. Build and approve a release, then publish it." : "No releases yet."}</Empty>}
        {shown.map((r) => (
          <div key={r.id} className="border-b border-line py-2 last:border-0">
            <b>v{r.agentVersion}</b> <Status value={r.status} /> <span className="muted">sha256 {r.checksum.slice(0, 16)}… · requested by {r.requestedBy}{r.approvedBy && ` · approved by ${r.approvedBy}`}</span>
            {r.message && <p className="text-warn">{r.message}</p>}
            <div className="mt-1 flex gap-2">
              <Button size="sm" onClick={() => fetchPackage.mutate(r)}>Download</Button>
              {r.status === "built" && <Button size="sm" onClick={async () => (await confirmed("Approve this release for publication?", "Approve")) && act.mutate({ path: `/releases/${r.id}/approve` })}>Approve</Button>}
              {r.status === "approved" && <Button size="sm" variant="primary" onClick={async () => (await confirmed("Publish to UNIO MCP?", "Publish")) && act.mutate({ path: `/releases/${r.id}/publish` })}>Publish to UNIO MCP</Button>}
              {r.status === "published" && <>
                <Button size="sm" onClick={() => act.mutate({ path: `/releases/${r.id}/sync` })}>Refresh status</Button>
                <Button size="sm" onClick={async () => (await confirmed("Request production deployment?", "Request")) && act.mutate({ path: `/releases/${r.id}/deploy`, body: { environment: "production" } })}>Request deployment</Button></>}
            </div>
          </div>
        ))}
      </Card>
    </Page>
  );
}

function Branches({ projectId }: { projectId: string }) {
  const { setBranch } = useStore();
  const branch = useStore((s) => s.branches[projectId] ?? "main");
  const branches = useQuery({ queryKey: ["branches", projectId], queryFn: () => api<any[]>(`/projects/${projectId}/branches`) });
  const act = useAction();
  const [conflict, setConflict] = useState<{ name: string; files: any[]; choice: Record<string, string> } | null>(null);

  const create = async () => {
    const answer = await ask({ title: "New branch from main", confirm: "Create", fields: [{ name: "name", label: "Name (lowercase-with-hyphens)" }] });
    if (answer) act.mutate({ path: `/projects/${projectId}/branches`, body: { name: answer.name } }, { onSuccess: () => setBranch(projectId, answer.name) });
  };
  // Merging needs the conflict details from a 409, which the shared helper discards.
  const merge = useMutation({
    mutationFn: async ({ name, resolutions }: { name: string; resolutions: Record<string, string> }) => {
      const response = await fetch(`/api/v1/projects/${projectId}/branches/${name}/merge`, {
        method: "POST", headers: { authorization: `Bearer ${useStore.getState().token}`, "content-type": "application/json" }, body: JSON.stringify({ resolutions }),
      });
      if (response.status === 204) return { name, conflicts: null };
      const body = await response.json();
      if (body.conflicts) return { name, conflicts: body.conflicts as any[] };
      throw new ApiError(body.title ?? "Merge failed.", response.status);
    },
    onSuccess: ({ name, conflicts }) => {
      if (conflicts) return setConflict({ name, files: conflicts, choice: {} });
      setConflict(null);
      setBranch(projectId, "main");
      act.mutate({ path: `/projects/${projectId}/versions`, method: "GET" }); // refreshes every view
    },
  });
  const remove = async (name: string) => {
    if (!(await ask({ title: `Delete branch ${name}?`, detail: "Its unmerged changes are lost. This cannot be undone.", confirm: "Delete", danger: true }))) return;
    setBranch(projectId, "main");
    act.mutate({ path: `/projects/${projectId}/branches/${name}`, method: "DELETE" });
  };

  return (
    <Card title="Branches" actions={<Button size="sm" onClick={create}>New branch</Button>}>
      {branches.data?.length === 0 && <Empty>Only main. Create a branch to try a change without touching main.</Empty>}
      {branches.data?.map((b) => (
        <div key={b.name} className="flex items-center gap-2 py-0.5">
          <b>{b.name}</b><span className="muted">{b.createdBy}</span>
          <span className="ml-auto flex gap-2">
            <Button size="sm" disabled={branch === b.name} onClick={() => setBranch(projectId, b.name)}>{branch === b.name ? "Editing" : "Switch"}</Button>
            <Button size="sm" onClick={() => merge.mutate({ name: b.name, resolutions: {} })}>Merge into main</Button>
            <Button size="sm" variant="danger" onClick={() => remove(b.name)}>Delete</Button>
          </span>
        </div>
      ))}
      {conflict && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="text-warn">Both main and {conflict.name} changed these files. Choose a side for each.</p>
          {conflict.files.map((f) => (
            <div key={f.path} className="mt-2">
              <div className="flex items-center gap-3"><code>{f.path}</code>
                {[["ours", "Keep main"], ["theirs", `Take ${conflict.name}`]].map(([value, label]) => <label key={value}><input type="radio" name={f.path} checked={conflict.choice[f.path] === value} onChange={() => setConflict({ ...conflict, choice: { ...conflict.choice, [f.path]: value } })} /> {label}</label>)}
              </div>
              <Diff path={f.path} before={f.ours ?? ""} after={f.theirs ?? ""} />
            </div>
          ))}
          <Button variant="primary" className="mt-2" disabled={conflict.files.some((f) => !conflict.choice[f.path])} onClick={() => merge.mutate({ name: conflict.name, resolutions: conflict.choice })}>Merge</Button>
        </div>
      )}
      <ErrorText error={act.error ?? merge.error ?? branches.error} />
    </Card>
  );
}

function Git({ projectId }: { projectId: string }) {
  const settings = useQuery({ queryKey: ["git", projectId], queryFn: () => api<Record<string, string>>(`/projects/${projectId}/git`) });
  const act = useAction();
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const values = form ?? settings.data ?? {};
  const [message, setMessage] = useState("");
  const [done, setDone] = useState("");
  const input = (key: string, label: string, placeholder: string) => (
    <Field label={label}><input className="field" placeholder={placeholder} value={values[key] ?? ""} onChange={(e) => setForm({ ...values, [key]: e.target.value })} /></Field>
  );
  return (
    <Card title="Git repository">
      <div className="grid grid-cols-2 gap-x-4">
        {input("url", "HTTPS URL", "https://host/team/repo.git")}
        {input("branch", "Branch", "main")}
        {input("directory", "Directory (optional)", "agents/my-agent")}
        {input("credentialRef", "Token reference", "env:NAME or vault:NAME")}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => act.mutate({ path: `/projects/${projectId}/git`, method: "PUT", body: values }, { onSuccess: () => setForm(null) })}>Save settings</Button>
        <input className="field !w-64" placeholder="Commit message" value={message} onChange={(e) => setMessage(e.target.value)} />
        <Button disabled={!settings.data?.url} onClick={() => act.mutate({ path: `/projects/${projectId}/git/push`, body: { message } }, { onSuccess: (r) => setDone(`Pushed ${r.commit.slice(0, 10)}.`) })}>Push main</Button>
        <Button disabled={!settings.data?.url} onClick={() => act.mutate({ path: `/projects/${projectId}/git/pull` }, { onSuccess: (r) => setDone(`Pulled into branch ${r.branch}. Review it, then merge.`) })}>Pull into a branch</Button>
      </div>
      {done && <p className="mt-2 text-ok">{done}</p>}
      <ErrorText error={act.error ?? settings.error} />
    </Card>
  );
}

function Reviews({ projectId }: { projectId: string }) {
  const reviews = useQuery({ queryKey: ["reviews", projectId], queryFn: () => api<any[]>(`/projects/${projectId}/reviews`) });
  const act = useAction();
  const [comment, setComment] = useState("");
  const decide = async (id: string, status: string) => {
    const answer = await ask({ title: status === "approved" ? "Approve this version" : "Request changes", confirm: "Submit", fields: [{ name: "comment", label: "Comment", optional: true }] });
    if (answer) act.mutate({ path: `/reviews/${id}`, method: "PATCH", body: { status, comment: answer.comment } });
  };
  return (
    <Card title="Reviews">
      <div className="mb-2 flex gap-2"><input className="field" placeholder="What should the reviewer look at?" value={comment} onChange={(e) => setComment(e.target.value)} />
        <Button onClick={() => act.mutate({ path: `/projects/${projectId}/reviews`, body: { comment } }, { onSuccess: () => setComment("") })}>Request review</Button></div>
      {reviews.data?.length === 0 && <Empty>No reviews requested.</Empty>}
      {reviews.data?.map((r) => (
        <div key={r.id} className="flex items-center gap-2 border-t border-line py-1.5">
          <b>#{r.version}</b><Status value={r.status} /><span className="muted">{r.requestedBy}{r.reviewer && ` → ${r.reviewer}`} {r.comment}</span>
          {r.status === "pending" && <span className="ml-auto flex gap-2"><Button size="sm" onClick={() => decide(r.id, "approved")}>Approve</Button><Button size="sm" onClick={() => decide(r.id, "changes_requested")}>Request changes</Button></span>}
        </div>
      ))}
      <ErrorText error={act.error ?? reviews.error} />
    </Card>
  );
}

export function Versions({ projectId }: { projectId: string }) {
  const versions = useQuery({ queryKey: ["versions", projectId], queryFn: () => api<any[]>(`/projects/${projectId}/versions`) });
  const project = useProject(projectId);
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const version = useQuery({ queryKey: ["version", selected], queryFn: () => api<any>(`/projects/${projectId}/versions/${selected}`), enabled: !!selected });
  const act = useAction();
  const paths = version.data ? [...new Set([...Object.keys(version.data.files), ...Object.keys(project.files)])].filter((p) => version.data.files[p] !== project.files[p]) : [];
  return (
    <Page title="Version control" hint="Snapshots, branches, reviews and the Git repository for this agent.">
      <Card title="Version history">
        <div className="mb-2 flex gap-2"><input className="field" placeholder="Snapshot message" value={message} onChange={(e) => setMessage(e.target.value)} />
          <Button onClick={() => act.mutate({ path: `/projects/${projectId}/versions`, body: { message } })}>Snapshot</Button></div>
        <ErrorText error={act.error ?? versions.error} />
        {versions.data?.map((v) => (
          <div key={v.id} className="flex items-center gap-2 py-0.5">
            <b>#{v.number}</b><span>{v.message}</span><span className="muted">{v.author} · {new Date(v.createdAt).toLocaleString()}</span>
            <span className="ml-auto flex gap-2">
              <Button size="sm" onClick={() => setSelected(v.id)}>Compare</Button>
              <Button size="sm" onClick={async () => (await confirmed(`Restore #${v.number}?`, "Restore", "The current content is snapshotted first.")) && act.mutate({ path: `/projects/${projectId}/versions/${v.id}/restore` })}>Restore</Button>
            </span>
          </div>
        ))}
      </Card>
      {version.data && <Card title={`#${version.data.number} compared with current`}>
        {!paths.length && <Empty>No differences.</Empty>}
        {paths.map((p) => <div key={p}><code>{p}</code><Diff path={p} before={version.data.files[p] ?? ""} after={project.files[p] ?? ""} /></div>)}
      </Card>}
      <Branches projectId={projectId} />
      <Reviews projectId={projectId} />
      <Git projectId={projectId} />
    </Page>
  );
}
