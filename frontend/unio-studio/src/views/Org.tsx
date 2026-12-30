import { FlowArrow, FolderSimplePlus, MagicWand, Plus, Storefront, type Icon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { Button, Card, Empty, ErrorText, Page, Status, ask } from "../components/ui";
import { useStore } from "../store";
import { ProjectCard, useProjects } from "./Projects";
import { useAction } from "./shared";

const STARTS: [Icon, string, string, string][] = [
  [FlowArrow, "Design an agent", "Create a project and lay it out on the canvas.", "/projects"],
  [MagicWand, "Describe a change", "Say what you want and review the diff before it applies.", "/builder"],
  [Storefront, "Use a template", "Start from an agent someone has already shared.", "/marketplace"],
];

export function Overview() {
  const projects = useProjects();
  const unio = useQuery({ queryKey: ["unio-health"], queryFn: () => api<any>("/integrations/unio/health") });
  const openProject = useStore((s) => s.openProject);
  const navigate = useNavigate();
  const recent = [...(projects.data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6);
  return (
    <Page title="Studio overview" hint="Pick up where you left off, or start something new."
      actions={<Button variant="primary" onClick={() => navigate("/projects")}><Plus size={16} />New project</Button>}>
      <ul className="grid gap-3 md:grid-cols-3">
        {STARTS.map(([Glyph, title, about, to]) => (
          <li key={title}>
            <button onClick={() => navigate(to)} className="flex h-full w-full cursor-pointer flex-col items-start gap-2 rounded-2xl border border-line bg-panel p-4 text-left shadow-card transition-colors hover:border-accent">
              <span className="grid size-10 place-items-center rounded-lg bg-accent-soft text-accent"><Glyph size={22} weight="duotone" /></span>
              <span className="text-[15px] font-semibold">{title}</span>
              <span className="muted">{about}</span>
            </button>
          </li>
        ))}
      </ul>
      <Card title="Continue working">
        {projects.data?.length === 0 && <Empty icon={<FolderSimplePlus size={22} weight="duotone" />}
          action={<Button onClick={() => navigate("/projects")}>Create a project</Button>}>No agent projects yet. Create your first one.</Empty>}
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-3">
          {recent.map((p) => <ProjectCard key={p.id} project={p} onOpen={() => { openProject(p.id); navigate("/designer"); }} />)}
        </ul>
      </Card>
      <p className="muted flex flex-wrap items-center gap-2">UNIO MCP <Status value={unio.data?.status ?? "checking"} />{unio.data?.agentRegistry && <span>agent registry {unio.data.agentRegistry}</span>}{unio.data?.detail && <span>{unio.data.detail}</span>}</p>
      <ErrorText error={projects.error ?? unio.error} />
    </Page>
  );
}

function ProjectAccess({ projectId }: { projectId: string }) {
  const access = useQuery({ queryKey: ["access", projectId], queryFn: () => api<any>(`/projects/${projectId}/grants`) });
  const act = useAction();
  const [form, setForm] = useState({ kind: "email", subject: "", role: "developer" });
  if (!access.data) return <ErrorText error={access.error} />;
  const a = access.data;
  const update = (body: object) => act.mutate({ path: `/projects/${projectId}/access`, method: "PUT", body });
  return (
    <Card title="Current project access">
      <p className="muted mb-2">Your role here: {a.role}</p>
      <label className="block"><input type="checkbox" checked={a.visibility === "restricted"} onChange={(e) => update({ visibility: e.target.checked ? "restricted" : "organisation" })} /> Restricted: only the owner, administrators and people granted below</label>
      <label className="block mb-3"><input type="checkbox" checked={a.requireReview} onChange={(e) => update({ requireReview: e.target.checked })} /> A release needs an approved review of the same content</label>
      {a.grants.map((g: any) => (
        <div key={g.id} className="flex items-center gap-2 py-0.5">
          <b>{g.user ?? `team ${g.team}`}</b><span className="muted">{g.role}</span>
          <Button size="sm" className="ml-auto" onClick={() => act.mutate({ path: `/projects/${projectId}/grants/${g.id}`, method: "DELETE" })}>Revoke</Button>
        </div>
      ))}
      <div className="mt-2 flex gap-2">
        <select className="field !w-28" aria-label="Grant to" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}><option value="email">person</option><option value="team">team</option></select>
        <input className="field" placeholder={form.kind === "email" ? "email@example.com" : "Team name"} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        <select className="field !w-32" aria-label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option>viewer</option><option>developer</option><option>admin</option></select>
        <Button disabled={!form.subject} onClick={() => act.mutate({ path: `/projects/${projectId}/grants`, body: { [form.kind]: form.subject, role: form.role } }, { onSuccess: () => setForm({ ...form, subject: "" }) })}>Grant</Button>
      </div>
      <ErrorText error={act.error} />
    </Card>
  );
}

export function Access() {
  const projectId = useStore((s) => s.projectId);
  const teams = useQuery({ queryKey: ["teams"], queryFn: () => api<any[]>("/teams") });
  const act = useAction();
  const create = async () => {
    const answer = await ask({ title: "New team", confirm: "Create", fields: [{ name: "name", label: "Team name" }] });
    if (answer) act.mutate({ path: "/teams", body: answer });
  };
  const addMember = async (id: string) => {
    const answer = await ask({ title: "Add a member", confirm: "Add", fields: [{ name: "email", label: "Their account email", type: "email" }] });
    if (answer) act.mutate({ path: `/teams/${id}/members`, body: answer });
  };
  return (
    <Page title="Teams and access" hint="Who can see and change each agent project.">
      {projectId ? <ProjectAccess key={projectId} projectId={projectId} /> : <Card><Empty>Open a project to manage who can access it.</Empty></Card>}
      <Card title="Teams" actions={<Button size="sm" onClick={create}>New team</Button>}>
        {teams.data?.length === 0 && <Empty>No teams yet.</Empty>}
        {teams.data?.map((t) => (
          <div key={t.id} className="border-b border-line py-2 last:border-0">
            <div className="flex items-center gap-2"><b>{t.name}</b>
              <span className="ml-auto flex gap-2"><Button size="sm" onClick={() => addMember(t.id)}>Add member</Button>
                <Button size="sm" variant="danger" onClick={async () => (await ask({ title: `Delete team ${t.name}?`, detail: "Access granted to the team is removed.", confirm: "Delete", danger: true })) && act.mutate({ path: `/teams/${t.id}`, method: "DELETE" })}>Delete</Button></span>
            </div>
            {t.members.map((m: any) => (
              <span key={m.id} className="mr-3 inline-flex items-center gap-1">{m.email}
                <Button size="sm" variant="ghost" aria-label={`Remove ${m.email}`} onClick={() => act.mutate({ path: `/teams/${t.id}/members?user_id=${m.id}`, method: "DELETE" })}>×</Button></span>
            ))}
          </div>
        ))}
        <ErrorText error={act.error ?? teams.error} />
      </Card>
    </Page>
  );
}

export function Settings() {
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<any>("/auth/me") });
  const users = useQuery({ queryKey: ["users"], queryFn: () => api<any[]>("/users"), retry: false });
  const audit = useQuery({ queryKey: ["audit"], queryFn: () => api<any[]>("/audit"), retry: false });
  const { theme, toggleTheme } = useStore();
  const [form, setForm] = useState({ email: "", password: "", role: "developer" });
  const act = useAction();
  return (
    <Page title="Settings">
      <Card title="Account" actions={<Button size="sm" onClick={toggleTheme}>Use {theme === "dark" ? "light" : "dark"} theme</Button>}>
        {me.data && <p>{me.data.email} · {me.data.role} · {me.data.organisation}</p>}
      </Card>
      {users.data && <Card title="People">
        {users.data.map((u) => <p key={u.id}>{u.email} <span className="muted">{u.role}</span></p>)}
        <div className="mt-2 flex gap-2">
          <input className="field" placeholder="email@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input className="field" type="password" placeholder="Password (12+)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <select className="field !w-32" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option>developer</option><option>viewer</option><option>admin</option></select>
          <Button onClick={() => act.mutate({ path: "/users", body: form }, { onSuccess: () => setForm({ email: "", password: "", role: "developer" }) })}>Add user</Button>
        </div>
        <ErrorText error={act.error} />
      </Card>}
      {audit.data && <Card title="Audit trail">
        {audit.data.map((a) => <p key={a.id}><span className="muted">{new Date(a.created_at).toLocaleString()}</span> {a.action} <span className="muted">{a.subject}</span></p>)}
      </Card>}
    </Page>
  );
}
