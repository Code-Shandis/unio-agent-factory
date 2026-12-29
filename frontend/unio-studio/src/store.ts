import { create } from "zustand";

export interface Draft { content: string; revision: number | null; }

interface State {
  token: string | null;
  projectId: string | null;
  /** Unsaved edits per "projectId:path". Canvas, forms and editor all write here, so switching views loses nothing. */
  drafts: Record<string, Draft>;
  /** Branch being viewed and edited, per project. Absent means main. */
  branches: Record<string, string>;
  theme: "dark" | "light";
  toggleTheme: () => void;
  setBranch: (projectId: string, branch: string) => void;
  signIn: (token: string) => void;
  signOut: () => void;
  openProject: (id: string | null) => void;
  setDraft: (key: string, draft: Draft | null) => void;
}

export const useStore = create<State>((set) => ({
  token: sessionStorage.getItem("unio.token"),
  projectId: sessionStorage.getItem("unio.project"),
  drafts: {},
  branches: {},
  theme: localStorage.getItem("unio.theme") === "light" ? "light" : "dark",
  toggleTheme: () => set((s) => {
    const theme = s.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("unio.theme", theme);
    return { theme };
  }),
  setBranch: (projectId, branch) => set((s) => ({ branches: { ...s.branches, [projectId]: branch } })),
  signIn: (token) => { sessionStorage.setItem("unio.token", token); set({ token }); },
  signOut: () => { sessionStorage.clear(); set({ token: null, projectId: null, drafts: {}, branches: {} }); },
  openProject: (projectId) => {
    if (projectId) sessionStorage.setItem("unio.project", projectId);
    else sessionStorage.removeItem("unio.project");
    set({ projectId });
  },
  setDraft: (key, draft) => set((s) => {
    const drafts = { ...s.drafts };
    if (draft) drafts[key] = draft;
    else delete drafts[key];
    return { drafts };
  }),
}));
