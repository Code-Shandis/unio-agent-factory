import {
  BookOpen, Brain, Bug, Cpu, FlaskIcon, FolderSimple, Gear, GitBranch, GithubLogo, House, MagicWand, Moon, Package,
  Plugs, RocketLaunch, SignOut, Storefront, Sun, TreeStructure, UsersThree, Wrench, ChartBar, FlowArrow, type Icon,
} from "@phosphor-icons/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import { api } from "./api";
import { Brand } from "./components/brand";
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

const NAV: { group: string; items: [string, string, ReactNode, Icon][] }[] = [
  { group: "", items: [["/", "Studio Overview", <Org.Overview />, House], ["/projects", "Agent Projects", <Page title="Agent projects"><Projects /></Page>, FolderSimple]] },
  { group: "Build", items: [
    ["/builder", "Agent Builder", needsProject((id) => <Agent.Builder projectId={id} />), MagicWand],
    ["/designer", "Visual Agent Designer", needsProject((id) => <Workspace projectId={id} />), FlowArrow],
    ["/multi-agent", "Multi-Agent Studio", needsProject((id) => <Team projectId={id} />), TreeStructure],
    ["/skills", "Agent Skills", needsProject((id) => <Agent.Skills projectId={id} />), BookOpen],
    ["/tools", "Tool Registry", needsProject((id) => <Agent.Tools projectId={id} />), Wrench],
    ["/mcp", "MCP Integrations", needsProject((id) => <Agent.Mcp projectId={id} />), Plugs],
    ["/models", "Model Providers", needsProject((id) => <Agent.Models projectId={id} />), Cpu],
    ["/memory", "Memory & Knowledge", needsProject((id) => <Data.Memory projectId={id} />), Brain],
  ] },
  { group: "Test", items: [
    ["/testing", "Agent Testing Lab", needsProject((id) => <Page title="Testing lab" hint="Talk to the saved agent, or run its evaluation suite."><Playground projectId={id} dirty={false} /></Page>), FlaskIcon],
    ["/debugger", "Agent Debugger", needsProject((id) => <Debugger projectId={id} />), Bug],
    ["/evaluations", "Evaluations", needsProject((id) => <Evaluations projectId={id} />), ChartBar],
  ] },
  { group: "Ship", items: [
    ["/releases", "Build & Releases", needsProject((id) => <Ship.Releases projectId={id} />), Package],
    ["/deployment", "Deployment", needsProject((id) => <Ship.Releases projectId={id} deployment />), RocketLaunch],
    ["/versions", "Version Control", needsProject((id) => <Ship.Versions projectId={id} />), GitBranch],
    ["/marketplace", "Agent Marketplace", <Marketplace />, Storefront],
  ] },
  { group: "Organisation", items: [["/access", "Teams & Access", <Org.Access />, UsersThree], ["/settings", "Settings", <Org.Settings />, Gear]] },
];

const REPOSITORY = "https://github.com/Code-Shandis/unio-agent-factory";
const Link = ({ to, children }: { to: string; children: ReactNode }) => (
  <a className="text-accent underline underline-offset-2" href={to} target="_blank" rel="noreferrer">{children}</a>
);
const SETUP = `git clone ${REPOSITORY}.git
cd unio-agent-factory
cp .env.example .env      # replace the three change-me values
docker compose -f infrastructure/docker/docker-compose.yml \\
  --env-file .env up --build -d`;

const STAGES: [Icon, string, string][] = [
  [FlowArrow, "Design", "On a canvas or in code. Both edit the same agent.json."],
  [Bug, "Test and debug", "Breakpoints, live traces, evaluation suites and human approval."],
  [RocketLaunch, "Ship", "Release what passes its tests, then export to VS Code or UNIO MCP."],
];

const ThemeButton = () => {
  const { theme, toggleTheme } = useStore();
  const label = theme === "dark" ? "Light theme" : "Dark theme";
  return <Button variant="ghost" size="icon" aria-label={label} title={label} onClick={toggleTheme}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</Button>;
};

/** The public front page: what this is, that it is open source, how to run your own, and the way in. */
function Landing() {
  return (
    <div className="h-full overflow-auto">
      <header className="mx-auto flex max-w-6xl items-center gap-4 px-6 py-4">
        <Brand />
        <nav aria-label="Project" className="ml-auto flex items-center gap-3">
          <a className="flex items-center gap-1.5 font-medium text-muted hover:text-ink" href={REPOSITORY} target="_blank" rel="noreferrer"><GithubLogo size={18} />Source on GitHub</a>
          <ThemeButton />
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-6 pb-16">
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-12 py-8 lg:grid-cols-[minmax(0,1fr)_23rem]">
          <div>
            <h1 className="text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl">Build AI agents as projects you can <span className="text-accent">test, review and ship.</span></h1>
            <p className="muted mt-4 max-w-2xl text-lg">Design visually or in code, run and debug in an isolated runtime, release only what passes its tests, and export to VS Code or UNIO MCP.</p>
            <ol className="mt-8 grid gap-x-6 gap-y-4 sm:grid-cols-3">
              {STAGES.map(([Glyph, name, about]) => (
                <li key={name} className="border-t border-line pt-4">
                  <h2 className="flex items-center gap-2 text-base font-semibold"><Glyph size={20} weight="duotone" className="text-accent" />{name}</h2>
                  <p className="muted mt-1">{about}</p>
                </li>
              ))}
            </ol>
          </div>
          <SignIn />
        </div>
        <img src="/studio.png" width={1600} height={900} alt="The visual designer showing an agent with its model, tools, knowledge and a team of specialists"
          className="h-auto w-full rounded-2xl border border-line shadow-card" />
        <div className="mt-14 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2">
          <section aria-labelledby="open-source">
            <h2 id="open-source" className="mb-2 text-xl font-bold">Open source</h2>
            <p>Licensed under <Link to={`${REPOSITORY}/blob/main/LICENSE`}>Apache-2.0</Link>: use it, change it and run it yourself.</p>
            <ul className="mt-3 space-y-2">
              <li><Link to={`${REPOSITORY}/blob/main/CONTRIBUTING.md`}>Contribute</Link> <span className="muted">code, docs or tests</span></li>
              <li><Link to={`${REPOSITORY}/issues`}>Report a bug or ask for a feature</Link></li>
              <li><Link to={`${REPOSITORY}/blob/main/SECURITY.md`}>Report a security problem</Link> <span className="muted">privately</span></li>
              <li><Link to={`${REPOSITORY}/blob/main/docs/CHECKLIST.md`}>What is verified and what is not</Link> <span className="muted">the project is pre-1.0</span></li>
            </ul>
          </section>
          <section aria-labelledby="setup">
            <h2 id="setup" className="mb-2 text-xl font-bold">Run your own</h2>
            <p className="muted mb-3">You need Docker with Compose. Then open http://localhost:5180.</p>
            <pre className="overflow-auto rounded-xl border border-line bg-panel p-4 leading-6">{SETUP}</pre>
            <p className="muted mt-3">Model keys are optional and stay on your server. <Link to={`${REPOSITORY}#setup`}>Full setup guide</Link></p>
          </section>
        </div>
      </main>
    </div>
  );
}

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
    <form className="order-first lg:order-none" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
      <Card title={register ? "Create an organisation" : "Sign in"} className="p-6">
        {register && input("organisation", "Organisation")}
        {input("email", "Email", "email")}
        {input("password", register ? "Password (12+ characters)" : "Password", "password")}
        <Button type="submit" variant="primary" className="w-full" disabled={submit.isPending}>{register ? "Create organisation" : "Sign in"}</Button>
        {providers.data?.oidc && <Button className="mt-2 w-full" onClick={() => window.location.assign("/api/v1/auth/oidc/start")}>Continue with single sign-on</Button>}
        <ErrorText error={submit.error ?? (ssoError ? new Error(ssoError) : null)} />
      </Card>
      <Button variant="ghost" className="mt-3 w-full" onClick={() => setRegister(!register)}>{register ? "I have an account" : "Create an organisation"}</Button>
    </form>
  );
}

function Shell() {
  const { projectId, openProject, signOut } = useStore();
  const branch = useStore((s) => (projectId ? s.branches[projectId] : undefined) ?? "main");
  const setBranch = useStore((s) => s.setBranch);
  const projects = useProjects();
  const branches = useQuery({ queryKey: ["branches", projectId], queryFn: () => api<{ name: string }[]>(`/projects/${projectId}/branches`), enabled: !!projectId });
  return (
    <div className="grid h-full grid-cols-[64px_minmax(0,1fr)] grid-rows-[56px_minmax(0,1fr)] lg:grid-cols-[232px_minmax(0,1fr)]">
      <header className="col-span-2 flex items-center gap-2 border-b border-line bg-panel px-3.5">
        <span className="overflow-hidden lg:w-[218px]"><Brand compact /></span>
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
        <span className="ml-auto" />
        <ThemeButton />
        <Button variant="ghost" onClick={signOut}><SignOut size={18} />Sign out</Button>
      </header>
      <nav aria-label="Studio" className="overflow-auto border-r border-line bg-panel px-2.5 pb-5">
        {NAV.map(({ group, items }) => (
          <div key={group} className="mt-3 space-y-0.5">
            {group && <p className="muted px-2.5 pt-2 pb-1 text-xs font-semibold max-lg:sr-only">{group}</p>}
            {items.map(([path, label, , Glyph]) => (
              <NavLink key={path} to={path} end title={label}
                className={({ isActive }) => cn("flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 font-medium", isActive ? "bg-accent-soft text-accent" : "text-muted hover:bg-raised hover:text-ink")}>
                {({ isActive }) => <><Glyph size={18} weight={isActive ? "fill" : "regular"} className="flex-none" /><span className="max-lg:sr-only">{label}</span></>}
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
  return <>{token ? <Shell /> : <Landing />}<Dialogs /></>;
}
