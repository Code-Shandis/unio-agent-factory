import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDeferredValue, useMemo } from "react";
import { api } from "./api";
import { useStore } from "./store";
import type { Spec } from "./spec";

export interface ProjectFile { path: string; content: string; revision: number; }
export interface Issue { severity: string; code: string; path: string; message: string; }

/** The single source of truth for an open project: saved files overlaid with drafts. */
export function useProject(projectId: string) {
  const client = useQueryClient();
  const { drafts, setDraft } = useStore();
  const branch = useStore((s) => s.branches[projectId] ?? "main");
  const filesKey = ["files", projectId, branch];
  const query = useQuery({ queryKey: filesKey, queryFn: () => api<ProjectFile[]>(`/projects/${projectId}/files?branch=${encodeURIComponent(branch)}`) });
  const prefix = `${projectId}@${branch}:`;

  const files = useMemo(() => {
    const out: Record<string, string> = {};
    for (const f of query.data ?? []) out[f.path] = f.content;
    for (const [key, d] of Object.entries(drafts)) if (key.startsWith(prefix)) out[key.slice(prefix.length)] = d.content;
    return out;
  }, [query.data, drafts, prefix]);
  const dirty = Object.keys(drafts).filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));

  const edit = (path: string, content: string) => {
    const saved = query.data?.find((f) => f.path === path);
    const draft = drafts[prefix + path];
    if (saved && saved.content === content) return setDraft(prefix + path, null);
    setDraft(prefix + path, { content, revision: draft ? draft.revision : saved?.revision ?? null });
  };

  const save = useMutation({
    mutationFn: async () => {
      for (const path of dirty) {
        const draft = useStore.getState().drafts[prefix + path];
        const stored = await api<ProjectFile>(`/projects/${projectId}/files`, "PUT", { path, content: draft.content, revision: draft.revision, branch });
        // Cache the new revision before the draft goes, so an immediate next edit is based on it.
        client.setQueryData<ProjectFile[]>(filesKey, (old = []) => [...old.filter((f) => f.path !== path), stored]);
        setDraft(prefix + path, null);
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: filesKey }),
  });

  const discard = () => dirty.forEach((p) => setDraft(prefix + p, null));

  const spec = useMemo<Spec | null>(() => {
    try {
      const value = JSON.parse(files["agent.json"] ?? "");
      if (!value?.identity || !value.intelligence) return null;
      // Fill gaps without reordering the keys already in the file.
      const defaults = { tools: [], mcpServers: [], skills: [], knowledge: [], team: [], limits: {}, memory: { persistent: false, retentionDays: 30 } };
      for (const [key, fallback] of Object.entries(defaults)) value[key] ??= fallback;
      return value;
    } catch { return null; }
  }, [files]);
  const setSpec = (change: (spec: Spec) => void) => {
    if (!spec) return;
    const next = structuredClone(spec);
    change(next);
    edit("agent.json", `${JSON.stringify(next, null, 2)}\n`);
  };

  const draftFiles = useDeferredValue(Object.fromEntries(dirty.map((p) => [p, files[p]])));
  const validation = useQuery({
    queryKey: ["validation", projectId, branch, draftFiles, query.dataUpdatedAt],
    queryFn: () => api<{ issues: Issue[]; stage: string; digest: string }>(`/projects/${projectId}/validation`, "POST", { files: draftFiles, branch }),
    enabled: !!query.data,
    placeholderData: (previous) => previous,
  });

  return { branch, files, spec, setSpec, edit, save, discard, dirty, loading: query.isLoading, error: query.error, validation: validation.data };
}
export type Project = ReturnType<typeof useProject>;
