import type { Spec } from "./spec";

export interface GraphNode { id: string; label: string; column: number; }
export interface GraphEdge { id: string; source: string; target: string; label?: string; }

/** The canvas is a projection of agent.json: every node and edge is configuration that the runtime executes. */
export function toGraph(spec: Spec): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const node = (id: string, label: string, column: number) => nodes.push({ id, label, column });
  const edge = (source: string, target: string, label?: string) => edges.push({ id: `${source}>${target}`, source, target, label });
  const root = `agent:${spec.identity?.name}`;

  node("input", "Input", 2);
  node(root, `Agent\n${spec.identity?.name}`, 3);
  node("output", "Output", 4);
  edge("input", root);
  edge(root, "output");
  node("model", `Model\n${spec.intelligence?.provider} / ${spec.intelligence?.model}`, 2);
  edge("model", root);
  if (spec.memory?.persistent) { node("memory", `Memory\n${spec.memory.retentionDays} days`, 2); edge("memory", root); }
  for (const k of spec.knowledge ?? []) { node(`knowledge:${k.name}`, `Knowledge\n${k.name}`, 2); edge(`knowledge:${k.name}`, root); }
  for (const s of spec.mcpServers ?? []) node(`server:${s.name}`, `MCP server\n${s.name}`, 0);
  for (const t of spec.tools ?? []) {
    node(`tool:${t.name}`, `Tool\n${t.name}${t.approval === "always" ? "\n(needs approval)" : ""}`, 1);
    edge(`tool:${t.name}`, root);
    if (t.server) edge(`server:${t.server}`, `tool:${t.name}`);
  }
  for (const m of spec.team ?? []) {
    node(`agent:${m.name}`, `Specialist\n${m.name}`, 5);
    edge(root, `agent:${m.name}`, "delegates");
    for (const to of m.delegatesTo ?? []) edge(`agent:${m.name}`, `agent:${to}`, "delegates");
    for (const tool of m.tools ?? []) edge(`tool:${tool}`, `agent:${m.name}`);
  }
  for (const step of spec.workflow?.steps ?? []) {
    node(`step:${step.id}`, `${step.when ? "Condition" : "Step"}\n${step.id} → ${step.agent}${step.requiresApproval ? "\n(approval gate)" : ""}`, 6);
    for (const d of step.dependsOn ?? []) edge(`step:${d}`, `step:${step.id}`, step.when?.step === d ? `if "${step.when.contains}"` : undefined);
  }
  return { nodes, edges };
}

const split = (id: string) => [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];

/** Applies a new or removed connection to the spec. Returns false when the connection has no meaning. */
export function setConnection(spec: Spec, source: string, target: string, connected: boolean): boolean {
  const [sk, sn] = split(source);
  const [tk, tn] = split(target);
  const toggle = (list: string[], value: string) => (connected ? [...new Set([...list, value])] : list.filter((v) => v !== value));
  if (sk === "tool" && tk === "agent") {
    const member = spec.team.find((m) => m.name === tn);
    if (!member) return false;
    member.tools = toggle(member.tools ?? [], sn);
    return true;
  }
  if (sk === "agent" && tk === "agent") {
    const member = spec.team.find((m) => m.name === sn);
    if (!member || sn === tn || !spec.team.some((m) => m.name === tn)) return false;
    member.delegatesTo = toggle(member.delegatesTo ?? [], tn);
    return true;
  }
  if (sk === "step" && tk === "step" && sn !== tn) {
    const step = spec.workflow?.steps.find((s) => s.id === tn);
    if (!step) return false;
    step.dependsOn = toggle(step.dependsOn ?? [], sn);
    if (!connected && step.when?.step === sn) delete step.when;
    return true;
  }
  return false;
}

export function removeNode(spec: Spec, id: string) {
  const [kind, name] = split(id);
  const without = <V,>(list: V[] | undefined, keep: (v: V) => boolean) => (list ?? []).filter(keep);
  if (kind === "tool") {
    spec.tools = without(spec.tools, (t) => t.name !== name);
    spec.team.forEach((m) => (m.tools = without(m.tools, (t) => t !== name)));
  } else if (kind === "server") {
    for (const t of spec.tools.filter((t) => t.server === name)) removeNode(spec, `tool:${t.name}`);
    spec.mcpServers = without(spec.mcpServers, (s) => s.name !== name);
  } else if (kind === "knowledge") spec.knowledge = without(spec.knowledge, (k) => k.name !== name);
  else if (id === "memory") {
    spec.memory.persistent = false;
    removeNode(spec, "tool:memory_save");
  } else if (kind === "agent" && name !== spec.identity.name) {
    spec.team = without(spec.team, (m) => m.name !== name);
    spec.team.forEach((m) => (m.delegatesTo = without(m.delegatesTo, (d) => d !== name)));
    if (spec.workflow) for (const s of spec.workflow.steps.filter((s) => s.agent === name)) removeNode(spec, `step:${s.id}`);
  } else if (kind === "step" && spec.workflow) {
    spec.workflow.steps = spec.workflow.steps.filter((s) => s.id !== name);
    spec.workflow.steps.forEach((s) => {
      s.dependsOn = without(s.dependsOn, (d) => d !== name);
      if (s.when?.step === name) delete s.when;
    });
    if (!spec.workflow.steps.length) delete spec.workflow;
  }
}

const COLUMN = 228;
const ROW = 96;

/** Default positions: one column per role, each centred on the same axis; workflow steps advance by depth. */
export function layout({ nodes, edges }: { nodes: GraphNode[]; edges: GraphEdge[] }): Record<string, { x: number; y: number }> {
  const depth = (id: string, seen: Set<string>): number => {
    if (seen.has(id)) return 0;
    const before = edges.filter((e) => e.target === id && e.source.startsWith("step:"));
    return before.length ? 1 + Math.max(...before.map((e) => depth(e.source, new Set([...seen, id])))) : 0;
  };
  const columns = new Map<number, string[]>();
  for (const n of nodes) {
    const column = n.column + (n.id.startsWith("step:") ? depth(n.id, new Set()) : 0);
    columns.set(column, [...(columns.get(column) ?? []), n.id]);
  }
  const out: Record<string, { x: number; y: number }> = {};
  // Unused roles take no space.
  [...columns.keys()].sort((a, b) => a - b).forEach((column, index) => {
    const ids = columns.get(column)!;
    ids.forEach((id, row) => { out[id] = { x: index * COLUMN, y: (row - (ids.length - 1) / 2) * ROW }; });
  });
  return out;
}
