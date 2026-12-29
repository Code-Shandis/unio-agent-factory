import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { Button, ErrorText, Status } from "../components/ui";
import type { Project } from "../project";

export function SaveBar({ project }: { project: Project }) {
  return (
    <>
      <Button variant="primary" disabled={!project.dirty.length || project.save.isPending} onClick={() => project.save.mutate()}>Save changes</Button>
    </>
  );
}

export function Diagnostics({ project }: { project: Project }) {
  return (
    <>
      <ErrorText error={project.error ?? project.save.error} />
      {!!project.validation?.issues.length && (
        <ul className="rounded-lg border border-line bg-panel px-3 py-2">
          {project.validation.issues.map((i, n) => <li key={n}><Status value={i.severity} /> <code>{i.path}</code> {i.message}</li>)}
        </ul>
      )}
    </>
  );
}

/** A request that changes server state, then refreshes everything it could have affected. */
export function useAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method = "POST", body }: { path: string; method?: string; body?: unknown }) => api<any>(path, method, body ?? (method === "POST" ? {} : undefined)),
    onSettled: () => client.invalidateQueries(),
  });
}
