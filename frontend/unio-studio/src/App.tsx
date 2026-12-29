import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import { api } from "./api";
import { Button, Card, Dialogs, ErrorText, Field, Page, cn } from "./components/ui";
import { useStore } from "./store";
import * as Agent from "./views/Agent";
import * as Data from "./views/Data";
import { Marketplace } from "./views/Marketplace";
import * as Org from "./views/Org";
import { Projects, useProjects } from "./views/Projects";
import { Debugger, Evaluations, Playground } from "./views/Runs";
import * as Ship from "./views/Ship";
import { Team } from "./views/Team";
import { Workspace } from "./views/Workspace";

const needsProject = (render: (id: string) => ReactNode) => {
  function Guard() {
    const id = useStore((s) => s.projectId);
    return id ? <div key={id} className="h-full">{render(id)}</div>
      : <Page title="Choose a project" hint="This screen works on one agent project."><Projects /></Page>;
  }
  return <Guard />;
};

const NAV: { group: string; items: [string, string, ReactNode][] }[] = [
  { group: "", items: [["/", "Studio Overview", <Org.Overview />], ["/projects", "Agent Projects", <Page title="Agent projects"><Projects /></Page>]] },
  { group: "Build", items: [
    ["/builder", "Agent Builder", needsProject((id) => <Agent.Builder projectId={id} />)],
    ["/designer", "Visual Agent Designer", needsProject((id) => <Workspace projectId={id} />)],
    ["/multi-agent", "Multi-Agent Studio", needsProject((id) => <Team projectId={id} />)],
    ["/skills", "Agent Skills", needsProject((id) => <Agent.Skills projectId={id} />)],
    ["/tools", "Tool Registry", needsProject((id) => <Agent.Tools projectId={id} />)],
    ["/mcp", "MCP Integrations", needsProject((id) => <Agent.Mcp projectId={id} />)],
    ["/models", "Model Providers", needsProject((id) => <Agent.Models projectId={id} />)],
    ["/memory", "Memory & Knowledge", needsProject((id) => <Data.Memory projectId={id} />)],
  ] },
  { group: "Test", items: [
    ["/testing", "Agent Testing Lab", needsProject((id) => <Page title="Testing lab" hint="Talk to the saved agent, or run its evaluation suite."><Playground projectId={id} dirty={false} /></Page>)],
    ["/debugger", "Agent Debugger", needsProject((id) => <Debugger projectId={id} />)],
    ["/evaluations", "Evaluations", needsProject((id) => <Evaluations projectId={id} />)],
  ] },
  { group: "Ship", items: [
    ["/releases", "Build & Releases", needsProject((id) => <Ship.Releases projectId={id} />)],
    ["/deployment", "Deployment", needsProject((id) => <Ship.Releases projectId={id} deployment />)],
    ["/versions", "Version Control", needsProject((id) => <Ship.Versions projectId={id} />)],
    ["/marketplace", "Agent Marketplace", <Marketplace />],
  ] },
  { group: "Organisation", items: [["/access", "Teams & Access", <Org.Access />], ["/settings", "Settings", <Org.Settings />]] },
];

function SignIn() {
  const signIn = useStore((s) => s.signIn);
  const [register, setRegister] = useState(false);
  const [form, setForm] = useState({ organisation: "", email: "", password: "" });
  const [ssoError, setSsoError] = useState("");
  const providers = useQuery({ queryKey: ["providers"], queryFn: () => api<{ oidc: boolean }>("/auth/providers") });
  const submit = useMutation({
    mutationFn: () => api<{ accessToken: string }>(`/auth/${register ? "register" : "login"}`, "POST", form),
    onSuccess: (r) => signIn(r.accessToken),
  });

  // The identity provider returns to "/#sso=<code>" or "/#sso_error=<message>".
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const code = params.get("sso");
    const error = params.get("sso_error");
    if (!code && !error) return;
    window.history.replaceState(null, "", window.location.pathname);
    if (error) setSsoError(error);
    if (code) api<{ accessToken: string }>("/auth/sso", "POST", { code }).then((r) => signIn(r.accessToken), (e) => setSsoError(e.message));
  }, [signIn]);

  const input = (key: keyof typeof form, label: string, type = "text") => (
    <Field label={label}><input className="field" type={type} required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></Field>
  );
  return (
    <form className="mx-auto max-w-sm px-4 pt-24" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
      <h1 className="text-xl font-semibold">UNIO Agent Factory</h1>
      <p className="muted mb-5">Design, test and release agents.</p>
      <Card title={register ? "Create an organisation" : "Sign in"}>
        {register && input("organisation", "Organisation")}
        {input("email", "Email", "email")}
        {input("password", register ? "Password (12+ characters)" : "Password", "password")}
        <Button type="submit" variant="primary" className="w-full" disabled={submit.isPending}>{register ? "Create organisation" : "Sign in"}</Button>
        {providers.data?.oidc && <Button className="mt-2 w-full" onClick={() => window.location.assign("/api/v1/auth/oidc/start")}>Continue with single sign-on</Button>}
        <ErrorText error={submit.error ?? (ssoError ? new Error(ssoError) : null)} />
      </Card>
      <Button variant="ghost" className="mt-3" onClick={() => setRegister(!register)}>{register ? "I have an account" : "Create an organisation"}</Button>
    </form>
  );
}

function Shell() {
  const { projectId, openProject, signOut, theme, toggleTheme } = useStore();
  const branch = useStore((s) => (projectId ? s.branches[projectId] : undefined) ?? "main");
  const setBranch = useStore((s) => s.setBranch);
  const projects = useProjects();
  const branches = useQuery({ queryKey: ["branches", projectId], queryFn: () => api<{ name: string }[]>(`/projects/${projectId}/branches`), enabled: !!projectId });
  return (
    <div className="grid h-full" style={{ gridTemplateColumns: "208px minmax(0,1fr)", gridTemplateRows: "46px minmax(0,1fr)" }}>
      <header className="col-span-2 flex items-center gap-2 border-b border-line bg-panel px-3">
        <span className="w-[196px] font-semibold">UNIO <span className="muted font-normal">Agent Factory</span></span>
        <select aria-label="Project" className="field !w-60" value={projectId ?? ""} onChange={(e) => openProject(e.target.value || null)}>
          <option value="">No project</option>
          {projects.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {projectId && !!branches.data?.length && (
          <select aria-label="Branch" className="field !w-48" value={branch} onChange={(e) => setBranch(projectId, e.target.value)}>
            <option>main</option>
            {branches.data.map((b) => <option key={b.name}>{b.name}</option>)}
          </select>
        )}
        <Button variant="ghost" className="ml-auto" onClick={toggleTheme}>{theme === "dark" ? "Light theme" : "Dark theme"}</Button>
        <Button variant="ghost" onClick={signOut}>Sign out</Button>
      </header>
      <nav aria-label="Studio" className="overflow-auto border-r border-line bg-panel px-2 pb-4">
        {NAV.map(({ group, items }) => (
          <div key={group} className="mt-3">
            {group && <p className="muted px-2 pb-1 text-xs">{group}</p>}
            {items.map(([path, label]) => (
              <NavLink key={path} to={path} end
                className={({ isActive }) => cn("block rounded-md px-2 py-[5px]", isActive ? "bg-accent-soft text-accent font-medium" : "hover:bg-raised")}>
                {label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <main className="min-h-0 overflow-auto">
        <Routes>{NAV.flatMap((g) => g.items).map(([path, , element]) => <Route key={path} path={path} element={element} />)}</Routes>
      </main>
    </div>
  );
}

export function App() {
  const token = useStore((s) => s.token);
  return <>{token ? <Shell /> : <SignIn />}<Dialogs /></>;
}
