import { Storefront } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { Button, Card, Empty, ErrorText, Page, ask } from "../components/ui";
import { useStore } from "../store";
import { useProjects } from "./Projects";
import { useAction } from "./shared";

export function Marketplace() {
  const templates = useQuery({ queryKey: ["templates"], queryFn: () => api<any[]>("/templates") });
  const projects = useProjects();
  const { projectId, openProject } = useStore();
  const act = useAction();
  const navigate = useNavigate();
  const current = projects.data?.find((p) => p.id === projectId);

  const publish = async () => {
    const answer = await ask({
      title: `Share ${current!.name} as a template`, confirm: "Share",
      fields: [
        { name: "name", label: "Template name", value: current!.name },
        { name: "description", label: "Description", optional: true },
        { name: "category", label: "Category", value: "general" },
        { name: "visibility", label: "Who can use it", options: ["organisation", "public"] },
      ],
    });
    if (answer) act.mutate({ path: "/templates", body: { ...answer, projectId } });
  };
  const use = async (template: any) => {
    const answer = await ask({ title: `New project from ${template.name}`, confirm: "Create", fields: [{ name: "name", label: "Project name (lowercase-with-hyphens)" }] });
    if (answer) act.mutate({ path: "/projects", body: { name: answer.name, description: template.description, templateId: template.id } },
      { onSuccess: (p) => { openProject(p.id); navigate("/designer"); } });
  };

  return (
    <Page title="Marketplace" hint="Templates shared inside your organisation, and public ones from others. Review a template's tools before you run it."
      actions={current && <Button variant="primary" onClick={publish}>Share current project</Button>}>
      <ErrorText error={act.error ?? templates.error} />
      {templates.data?.length === 0 && <Empty icon={<Storefront size={22} weight="duotone" />}>No templates yet. Open a project and share it.</Empty>}
      <div className="grid gap-4 md:grid-cols-2">
      {templates.data?.map((t) => (
        <Card key={t.id} title={t.name} actions={<>
          {t.own && <Button size="sm" variant="danger" onClick={() => act.mutate({ path: `/templates/${t.id}`, method: "DELETE" })}>Remove</Button>}
          <Button size="sm" onClick={() => use(t)}>Use template</Button></>}>
          <p>{t.description}</p>
          <p className="muted">{t.category} · {t.visibility} · by {t.author} · used {t.uses} times</p>
        </Card>
      ))}
      </div>
    </Page>
  );
}
