import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { api } from "../api";
import { Button, Card, Empty, ErrorText, Field, Status, ask } from "../components/ui";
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

export function Projects() {
  const projects = useProjects();
  const client = useQueryClient();
  const navigate = useNavigate();
  const openProject = useStore((s) => s.openProject);
  const templates = useQuery({ queryKey: ["templates"], queryFn: () => api<{ id: string; name: string }[]>("/templates") });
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
  const confirmRemove = async (p: Summary) => {
    if (await ask({ title: `Delete ${p.name}?`, detail: "The project and its history are deleted. This cannot be undone.", confirm: "Delete", danger: true })) remove.mutate(p.id);
  };

  return (
    <div className="space-y-4">
      <Card title="New agent project">
        <form onSubmit={form.handleSubmit((v) => create.mutate(v))} className="grid grid-cols-2 gap-x-4">
          <Field label="Name"><input className="field" {...form.register("name")} />{form.formState.errors.name && <span className="text-bad">{form.formState.errors.name.message}</span>}</Field>
          <Field label="Start from"><select className="field" {...form.register("templateId")}>
            <option value="">Blank agent</option>
            {templates.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select></Field>
          <Field label="What should it do?" className="col-span-2"><input className="field" {...form.register("description")} /></Field>
          <div><Button type="submit" variant="primary" disabled={create.isPending}>Create</Button></div>
          <ErrorText error={create.error} />
        </form>
      </Card>
      <Card title="Your projects">
        <ErrorText error={projects.error ?? remove.error} />
        {projects.data?.length === 0 && <Empty>No projects yet. Create one above.</Empty>}
        {!!projects.data?.length && <table className="table">
          <thead><tr><th>Name</th><th>Stage</th><th>Owner</th><th>Updated</th><th /></tr></thead>
          <tbody>
            {projects.data.map((p) => (
              <tr key={p.id}>
                <td><button className="cursor-pointer font-medium text-accent hover:underline" onClick={() => open(p.id)}>{p.name}</button></td>
                <td><Status value={p.stage} /></td><td>{p.owner}</td><td>{new Date(p.updatedAt).toLocaleString()}</td>
                <td className="text-right"><Button size="sm" variant="danger" onClick={() => confirmRemove(p)}>Delete</Button></td>
              </tr>
            ))}
          </tbody>
        </table>}
      </Card>
    </div>
  );
}
