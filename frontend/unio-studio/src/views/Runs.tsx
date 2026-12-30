import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ChartBar, ChatCircleDots, CursorClick, Flask, Play } from "@phosphor-icons/react";
import { api } from "../api";
import { Button, Card, Empty, ErrorText, Page, Status, cn } from "../components/ui";
import { useStore } from "../store";
import { follow } from "../stream";

export interface RunSummary { id: string; kind: string; status: string; input: string; digest: string; createdAt: string; }
const live = (status?: string) => status === "queued" || status === "running";
const waiting = (status: string) => status === "awaiting_approval" || status === "paused";

export const useRuns = (projectId: string) =>
  useQuery({
    queryKey: ["runs", projectId],
    queryFn: () => api<RunSummary[]>(`/projects/${projectId}/executions`),
    refetchInterval: (q) => (q.state.data?.some((r) => live(r.status)) ? 1000 : false),
  });

export function useStartRun(projectId: string, onStart: (id: string) => void) {
  const client = useQueryClient();
  const branch = useStore((s) => s.branches[projectId] ?? "main");
  return useMutation({
    mutationFn: (body: { kind: "playground" | "test"; input?: string; breakpoints?: string[] }) => api<RunSummary>(`/projects/${projectId}/executions`, "POST", { ...body, branch }),
    onSuccess: (run) => { onStart(run.id); client.invalidateQueries({ queryKey: ["runs", projectId] }); },
  });
}

/** Result, approvals and the execution timeline of one run. Events stream in while it is running. */
export function RunDetail({ id, onOpen }: { id: string; onOpen?: (id: string) => void }) {
  const client = useQueryClient();
  const run = useQuery({ queryKey: ["run", id], queryFn: () => api<any>(`/executions/${id}`), refetchInterval: (q) => (live(q.state.data?.status) ? 2000 : false) });
  const [streamed, setStreamed] = useState<any[]>([]);
  const running = live(run.data?.status);
  useEffect(() => {
    if (!running) return;
    const stop = new AbortController();
    setStreamed([]);
    follow(id, useStore.getState().token, stop.signal, (event) => setStreamed((all) => [...all, event]))
      .then(() => client.invalidateQueries({ queryKey: ["run", id] }))
      .catch(() => {}); // Polling above still completes the view.
    return () => stop.abort();
  }, [id, running, client]);

  const act = useMutation({
    mutationFn: ({ verb, body }: { verb: string; body?: unknown }) => api<RunSummary>(`/executions/${id}/${verb}`, "POST", body),
    onSuccess: (result, { verb }) => {
      if (verb === "replay") onOpen?.(result.id);
      setDecisions({});
      client.invalidateQueries({ queryKey: ["run", id] });
      client.invalidateQueries({ queryKey: ["runs"] });
    },
  });
  const [decisions, setDecisions] = useState<Record<string, boolean>>({});
  if (!run.data) return <ErrorText error={run.error} />;
  const r = run.data;
  const trace = r.trace.length >= streamed.length ? r.trace : streamed;
  const paused = r.status === "paused";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Status value={r.status} /><span className="muted">{r.kind}</span>
        {r.result.durationMs !== undefined && <span className="muted">{r.result.durationMs} ms</span>}
        {r.result.usage && <span className="muted">{r.result.usage.inputTokens + r.result.usage.outputTokens} tokens · {r.result.usage.costUsd == null ? "cost unknown" : `$${r.result.usage.costUsd.toFixed(4)}`}</span>}
        {running && <Button size="sm" onClick={() => act.mutate({ verb: "pause" })}>Pause</Button>}
        {(running || waiting(r.status)) && <Button size="sm" variant="danger" onClick={() => act.mutate({ verb: "cancel" })}>Cancel</Button>}
        {["playground", "replay"].includes(r.kind) && !running && !waiting(r.status) && <Button size="sm" onClick={() => act.mutate({ verb: "replay" })}>Replay safely</Button>}
      </div>
      <ErrorText error={act.error} />
      {r.result.error && <p className="text-bad">{r.result.error}</p>}
      {paused && (
        <Card title="Paused">
          {r.approvals.map((a: any) => <p key={a.id}>Next: <b>{a.tool}</b> by {a.agent} <code className="muted">{a.tool !== "continue" && JSON.stringify(a.input)}</code></p>)}
          <div className="mt-2 flex gap-2">
            <Button variant="primary" onClick={() => act.mutate({ verb: "approve", body: { approvals: Object.fromEntries(r.approvals.map((a: any) => [a.id, true])) } })}>Resume</Button>
            <Button onClick={() => act.mutate({ verb: "approve", body: { breakpoints: [], approvals: Object.fromEntries(r.approvals.map((a: any) => [a.id, true])) } })}>Resume without breakpoints</Button>
          </div>
        </Card>
      )}
      {r.status === "awaiting_approval" && (
        <Card title="Human approval required">
          {r.approvals.map((a: any) => (
            <div key={a.id} className="mb-2">
              <b>{a.tool}</b> <code className="muted">{JSON.stringify(a.input)}</code>
              <div className="flex gap-2">
                <Button size="sm" variant={decisions[a.id] === true ? "primary" : "default"} onClick={() => setDecisions({ ...decisions, [a.id]: true })}>Approve</Button>
                <Button size="sm" variant={decisions[a.id] === false ? "primary" : "default"} onClick={() => setDecisions({ ...decisions, [a.id]: false })}>Reject</Button>
              </div>
            </div>
          ))}
          <Button variant="primary" disabled={r.approvals.some((a: any) => decisions[a.id] === undefined)} onClick={() => act.mutate({ verb: "approve", body: { approvals: decisions } })}>Submit decisions</Button>
        </Card>
      )}
      {r.result.output && <pre className="rounded-xl border border-line bg-bg p-4 whitespace-pre-wrap">{r.result.output}</pre>}
      {r.result.results?.map((c: any) => (
        <details key={c.name} className="rounded-md border border-line px-3 py-1.5">
          <summary><Status value={c.passed ? "succeeded" : "failed"} /> {c.name} <span className="muted">{c.durationMs} ms</span></summary>
          <pre className="whitespace-pre-wrap">{c.output || c.error}</pre>
          <ul>{c.assertions.map((a: any, i: number) => <li key={i} className={a.ok ? "text-ok" : "text-bad"}>{a.ok ? "Passed" : "Failed"}: {a.detail}</li>)}</ul>
        </details>
      ))}
      <ol>
        {trace.map((e: any) => (
          <li key={`${e.seq}-${e.ts}`}>
            <details>
              <summary><span className="muted font-mono">{e.ts.slice(11, 23)}</span> <b>{e.type}</b> <span className="muted">{e.agent}</span></summary>
              <pre className="rounded-md border border-line bg-bg p-2 overflow-auto whitespace-pre-wrap">{JSON.stringify(e.data, null, 2)}</pre>
            </details>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Playground({ projectId, dirty }: { projectId: string; dirty: boolean }) {
  const [input, setInput] = useState("");
  const [breakpoints, setBreakpoints] = useState("");
  const [current, setCurrent] = useState<string | null>(null);
  const start = useStartRun(projectId, setCurrent);
  const points = breakpoints.split(",").map((b) => b.trim()).filter(Boolean);
  return (
    <div className="space-y-3">
      {dirty && <p className="text-warn">Runs use saved files. Save your changes first.</p>}
      <textarea className="field" rows={3} placeholder="Message for the agent" value={input} onChange={(e) => setInput(e.target.value)} />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={!input.trim() || start.isPending} onClick={() => start.mutate({ kind: "playground", input, breakpoints: points })}><Play size={15} weight="fill" />Run</Button>
        <Button disabled={start.isPending} onClick={() => start.mutate({ kind: "test" })}><Flask size={16} />Run evaluation suite</Button>
        <input aria-label="Breakpoints" className="field !w-72 ml-auto" placeholder="Breakpoints: model, a tool name, or *" value={breakpoints} onChange={(e) => setBreakpoints(e.target.value)} />
      </div>
      <ErrorText error={start.error} />
      {current ? <RunDetail key={current} id={current} onOpen={setCurrent} />
        : <Empty icon={<ChatCircleDots size={22} weight="duotone" />}>Send the agent a message to see its reply, what it cost and every step it took.</Empty>}
    </div>
  );
}

export function Debugger({ projectId }: { projectId: string }) {
  const runs = useRuns(projectId);
  const [id, setId] = useState<string | null>(null);
  return (
    <Page title="Debugger" hint="Pick an execution to inspect every step. Set breakpoints when you start a run in the testing lab.">
      <div className="grid gap-4" style={{ gridTemplateColumns: "300px minmax(0,1fr)" }}>
        <Card title="Executions">
          <ErrorText error={runs.error} />
          {runs.data?.length === 0 && <Empty>No executions yet. Run the agent in the testing lab.</Empty>}
          {runs.data?.map((r) => (
            <button key={r.id} className={cn("block w-full cursor-pointer truncate rounded px-1.5 py-1 text-left", r.id === id ? "bg-accent-soft" : "hover:bg-raised")} onClick={() => setId(r.id)}>
              <Status value={r.status} /> {r.kind} <span className="muted">{new Date(r.createdAt).toLocaleTimeString()} {r.kind === "builder" ? "" : r.input}</span>
            </button>
          ))}
        </Card>
        <div>{id ? <RunDetail key={id} id={id} onOpen={setId} /> : <Empty icon={<CursorClick size={22} weight="duotone" />}>Select an execution to see its steps.</Empty>}</div>
      </div>
    </Page>
  );
}

export function Evaluations({ projectId }: { projectId: string }) {
  const runs = useRuns(projectId);
  const tests = runs.data?.filter((r) => r.kind === "test" && ["succeeded", "failed"].includes(r.status)).slice(0, 8) ?? [];
  const details = useQuery({
    queryKey: ["evaluations", tests.map((t) => t.id)],
    queryFn: () => Promise.all(tests.map((t) => api<any>(`/executions/${t.id}`))),
    enabled: tests.length > 0,
  });
  const names = [...new Set(details.data?.flatMap((d) => d.result.results?.map((r: any) => r.name) ?? []) ?? [])];
  return (
    <Page title="Evaluations" hint="Did a change break a case? Newest run first, one column per content digest.">
      <Card title="Regression comparison">
        {!tests.length && <Empty icon={<ChartBar size={22} weight="duotone" />}>No finished evaluation runs. Run the suite from the testing lab.</Empty>}
        {!!names.length && <table className="table">
          <thead><tr><th>Case</th>{details.data?.map((d) => <th key={d.id} className="font-mono">{d.digest.slice(0, 7)}</th>)}</tr></thead>
          <tbody>{names.map((n) => (
            <tr key={n}><td>{n}</td>{details.data?.map((d) => {
              const r = d.result.results?.find((x: any) => x.name === n);
              return <td key={d.id}>{r ? <><Status value={r.passed ? "succeeded" : "failed"} /> <span className="muted">{r.durationMs} ms · {r.usage.inputTokens + r.usage.outputTokens} tok</span></> : "–"}</td>;
            })}</tr>
          ))}</tbody>
        </table>}
        <ErrorText error={details.error} />
      </Card>
    </Page>
  );
}
