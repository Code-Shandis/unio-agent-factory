import Editor, { DiffEditor, loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import editorWorker from "monaco-editor/editor/editor.worker?worker";
import jsonWorker from "monaco-editor/language/json/json.worker?worker";
import { agentSchema } from "../agentSchema";
import { useStore } from "../store";

// Bundled locally: the studio loads no code from a CDN.
self.MonacoEnvironment = { getWorker: (_, label) => (label === "json" ? new jsonWorker() : new editorWorker()) };
loader.config({ monaco });
monaco.json.jsonDefaults.setDiagnosticsOptions({
  validate: true,
  schemas: [{ uri: "unio://schemas/agent.v1.json", fileMatch: ["*agent.json"], schema: agentSchema }],
});

export const language = (path: string) =>
  path.endsWith(".json") ? "json" : path.endsWith(".md") ? "markdown" : /\.tsx?$/.test(path) ? "typescript" : /\.jsx?$/.test(path) ? "javascript" : /\.ya?ml$/.test(path) ? "yaml" : path.endsWith(".rb") ? "ruby" : path.endsWith(".py") ? "python" : "plaintext";

const useEditorTheme = () => (useStore((s) => s.theme) === "light" ? "light" : "vs-dark");

export const Code = ({ path, value, onChange }: { path: string; value: string; onChange: (v: string) => void }) => (
  <Editor path={path} language={language(path)} value={value} theme={useEditorTheme()} onChange={(v) => onChange(v ?? "")}
    options={{ minimap: { enabled: false }, wordWrap: "on", automaticLayout: true, tabSize: 2 }} />
);

export const Diff = ({ path, before, after }: { path: string; before: string; after: string }) => (
  <DiffEditor height="260px" language={language(path)} original={before} modified={after} theme={useEditorTheme()}
    keepCurrentOriginalModel keepCurrentModifiedModel options={{ readOnly: true, minimap: { enabled: false }, automaticLayout: true }} />
);
