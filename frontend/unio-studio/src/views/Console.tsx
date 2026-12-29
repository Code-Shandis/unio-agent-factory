import { useEffect, useRef, useState } from "react";
import { api, download } from "../api";
import type { Project } from "../project";

const HELP = `Commands (this is the studio console, not a system shell):
  validate            check the project, including unsaved edits
  files               list project files
  cat <path>          print a file
  run <message>       run the saved agent
  test                run the evaluation suite
  runs                list recent runs
  export <target>     download vscode | vscode-plugin | portable | unio
  clear               empty the console`;

export function Console({ project, projectId }: { project: Project; projectId: string }) {
  const [lines, setLines] = useState<string[]>(["Type help for the list of commands."]);
  const [command, setCommand] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [at, setAt] = useState(-1);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [lines]); // braces: newer browsers return a Promise here
  const print = (...text: string[]) => setLines((l) => [...l, ...text].slice(-500));

  const execute = async (input: string) => {
    const [name, ...rest] = input.split(" ");
    const argument = rest.join(" ").trim();
    const branch = project.branch;
    if (name === "clear") return setLines([]);
    print(`> ${input}`);
    if (name === "help") return print(HELP);
    if (name === "files") return print(...Object.keys(project.files).sort());
    if (name === "cat") return print(project.files[argument] ?? `No file named '${argument}'.`);
    if (name === "validate") {
      const issues = project.validation?.issues ?? [];
      return print(...(issues.length ? issues.map((i) => `${i.severity}  ${i.path}  ${i.message}`) : ["No problems found."]));
    }
    if (name === "runs") {
      const runs = await api<any[]>(`/projects/${projectId}/executions`);
      return print(...(runs.length ? runs.slice(0, 10).map((r) => `${r.status}  ${r.kind}  ${r.input}`) : ["No runs yet."]));
    }
    if (name === "export") return download(`/projects/${projectId}/export?target=${encodeURIComponent(argument || "portable")}&branch=${encodeURIComponent(branch)}`, `agent-${argument || "portable"}.zip`);
    if (name === "run" || name === "test") {
      if (name === "run" && !argument) return print("Usage: run <message>");
      if (project.dirty.length) print("Note: runs use saved files; unsaved edits are not included.");
      let run = await api<any>(`/projects/${projectId}/executions`, "POST", { kind: name === "run" ? "playground" : "test", input: argument, branch });
      for (let i = 0; i < 300 && ["queued", "running"].includes(run.status); i++) {
        await new Promise((r) => setTimeout(r, 700));
        run = await api<any>(`/executions/${run.id}`);
      }
      return print(`${run.status}`, run.result?.output ?? run.result?.error ?? "",
        ...(run.result?.results ?? []).map((c: any) => `${c.passed ? "pass" : "FAIL"}  ${c.name}`));
    }
    print(`Unknown command '${name}'. Type help.`);
  };

  return (
    <div className="h-full overflow-auto p-3 font-mono" onClick={(e) => (e.currentTarget.querySelector("input") as HTMLInputElement).focus()}>
      {lines.map((l, i) => <pre key={i} className="whitespace-pre-wrap">{l}</pre>)}
      <form onSubmit={(e) => {
        e.preventDefault();
        const input = command.trim();
        if (!input) return;
        setHistory((h) => [input, ...h].slice(0, 50)); setAt(-1); setCommand("");
        execute(input).catch((error) => print(`error: ${error.message}`));
      }} className="flex gap-2">
        <span className="text-accent">&gt;</span>
        <input aria-label="Console command" className="flex-1 bg-transparent outline-none" value={command} spellCheck={false}
          onChange={(e) => setCommand(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            const next = Math.max(-1, Math.min(history.length - 1, at + (e.key === "ArrowUp" ? 1 : -1)));
            setAt(next); setCommand(next < 0 ? "" : history[next]);
          }} />
      </form>
      <div ref={end} />
    </div>
  );
}
