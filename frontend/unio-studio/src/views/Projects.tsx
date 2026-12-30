import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FilePlus, FolderSimplePlus, Stack, Trash } from "@phosphor-icons/react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { api } from "../api";
import { Button, Card, Empty, ErrorText, Field, Status, ask, cn } from "../components/ui";
import { useStore } from "../store";

// The Content-Security-Policy forbids eval; stop Zod probing for it.
z.config({ jitless: true });

export interface Summary { id: string; name: string; owner: string; stage: string; role: string; updatedAt: string; }
export const useProjects = () => useQuery({ queryKey: ["projects"], queryFn: () => api<Summary[]>("/projects") });

const schema = z.object({
  name: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Lowercase words joined by hyphens").max(64),
  description: z.string().max(1024),
  templateId: z.string(),
});

/** One project as a card. The whole card opens it; other actions sit above that hit area. */
export function ProjectCard({ project: p, onOpen, onRemove }: { project: Summary; onOpen: () => void; onRemove?: () => void }) {
  return (
    <li className="relative flex flex-col gap-3 rounded-xl border border-line bg-raised/50 p-4 transition-colors hover:border-accent">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="grid size-10 flex-none place-items-center rounded-lg bg-accent-soft text-base font-bold uppercase text-accent">{p.name.slice(0, 2)}</span>
        <div className="min-w-0 flex-1">
          <button className="block w-full cursor-pointer truncate text-left text-[15px] font-semibold after:absolute after:inset-0 after:rounded-xl" onClick={onOpen}>{p.name}</button>
          <p className="muted truncate text-[12.5px]">{p.owner}</p>
        </div>
        {onRemove && <Button size="sm" variant="ghost" className="relative z-10" aria-label={`Delete ${p.name}`} title="Delete" onClick={onRemove}><Trash size={16} /></Button>}
      </div>
      <div className="flex items-center justify-between gap-2">
        <Status value={p.stage} />
        <time className="muted text-[12.5px]" dateTime={p.updatedAt}>{new Date(p.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</time>
      </div>
    </li>
  );
}

export function Projects() {
  const projects = useProjects();
  const client = useQueryClient();
  const navigate = useNavigate();
  const openProject = useStore((s) => s.openProject);
  const templates = useQuery({ queryKey: ["templates"], queryFn: () => api<{ id: string; name: string; description: string }[]>("/templates") });
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { name: "", description: "", templateId: "" } });
  const open = (id: string) => { openProject(id); navigate("/designer"); };
  const create = useMutation({
    mutationFn: (values: z.infer<typeof schema>) => api<Summary>("/projects", "POST", values),
    onSuccess: (p) => { client.invalidateQueries({ queryKey: ["projects"] }); form.reset(); open(p.id); },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/projects/${id}`, "DELETE"),
    onSuccess: () => { openProject(null); client.invalidateQueries({ queryKey: ["projects"] }); },
  });
  const chosen = form.watch("templateId");
  const confirmRemove = async (p: Summary) => {
    if (await ask({ title: `Delete ${p.name}?`, detail: "The project and its history are deleted. This cannot be undone.", confirm: "Delete", danger: true })) remove.mutate(p.id);
  };

  return (
    <div className="space-y-4">
      <Card title="New agent project">
        <form onSubmit={form.handleSubmit((v) => create.mutate(v))}>
          <fieldset className="mb-4">
            <legend className="mb-2 font-medium">Start from</legend>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2.5">
              {[{ id: "", name: "Blank agent", description: "An empty project you shape yourself." }, ...(templates.data ?? [])].map((t) => {
                const Glyph = t.id ? Stack : FilePlus;
                return (
                  <label key={t.id} className={cn("flex cursor-pointer gap-2.5 rounded-xl border p-3 has-focus-visible:outline-2 has-focus-visible:outline-accent", chosen === t.id ? "border-accent bg-accent-soft" : "border-line hover:border-line-strong")}>
                    <input type="radio" className="sr-only" value={t.id} aria-label={t.name} {...form.register("templateId")} />
                    <Glyph size={22} weight="duotone" className={cn("mt-0.5 flex-none", chosen === t.id ? "text-accent" : "text-muted")} />
                    <span className="min-w-0">
                      <span className="block font-semibold">{t.name}</span>
                      <span className="muted line-clamp-2 text-[12.5px]">{t.description}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="grid gap-x-4 sm:grid-cols-[16rem_minmax(0,1fr)]">
            <Field label="Name"><input className="field" placeholder="support-triage" {...form.register("name")} />{form.formState.errors.name && <span className="text-bad">{form.formState.errors.name.message}</span>}</Field>
            <Field label="What should it do?"><input className="field" placeholder="Sort incoming tickets and draft a first reply" {...form.register("description")} /></Field>
          </div>
          <Button type="submit" variant="primary" disabled={create.isPending}><FolderSimplePlus size={17} />Create</Button>
          <ErrorText error={create.error} />
        </form>
      </Card>
      <Card title="Your projects">
        <ErrorText error={projects.error ?? remove.error} />
        {projects.data?.length === 0 && <Empty icon={<FolderSimplePlus size={22} weight="duotone" />}>No projects yet. Create one above.</Empty>}
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-3">
          {projects.data?.map((p) => <ProjectCard key={p.id} project={p} onOpen={() => open(p.id)} onRemove={() => confirmRemove(p)} />)}
        </ul>
      </Card>
    </div>
  );
}
