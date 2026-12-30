import { Background, Controls, Handle, MiniMap, Panel, Position, ReactFlow, type Connection, type Edge, type Node, type NodeProps, type ReactFlowInstance } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Brain, Cpu, FileText, HardDrives, ListChecks, Robot, SignOut, User, Wrench, type Icon } from "@phosphor-icons/react";
import { Button, Field, ask } from "../components/ui";
import { layout, removeNode, setConnection, toGraph } from "../graph";
import type { Project } from "../project";
import type { Spec } from "../spec";
import { useStore } from "../store";

type AgentNodeType = Node<{ kind: string; title: string; meta: string; root: boolean }, "agent">;

/** Icon and hue for each kind of node, keyed by the id prefix. */
const KINDS: Record<string, [Icon, string]> = {
  agent: [Robot, "agent"], specialist: [User, "agent"], model: [Cpu, "model"], tool: [Wrench, "tool"], server: [HardDrives, "server"],
  knowledge: [FileText, "knowledge"], memory: [Brain, "memory"], step: [ListChecks, "step"], input: [ArrowRight, "io"], output: [SignOut, "io"],
};

function AgentNode({ id, data }: NodeProps<AgentNodeType>) {
  const prefix = id.split(":")[0];
  const [Glyph, hue] = KINDS[prefix === "agent" && !data.root ? "specialist" : prefix] ?? KINDS.agent;
  return (
    <div className="agent-node" data-root={data.root} style={{ "--kind": `var(--k-${hue})` } as React.CSSProperties}>
      <Handle type="target" position={Position.Left} />
      <span className="kind-chip"><Glyph size={17} weight="duotone" /></span>
      <div className="min-w-0 leading-tight">
        {data.kind && <p className="muted text-[11.5px]">{data.kind}</p>}
        <p className="truncate font-semibold" title={data.title}>{data.title}</p>
        {data.meta && <p className="muted truncate text-[11.5px]" title={data.meta}>{data.meta}</p>}
      </div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
const nodeTypes = { agent: AgentNode };

export function Designer({ project, onSelect }: { project: Project; onSelect: (id: string | null) => void }) {
  const { spec, setSpec } = project;
  const theme = useStore((s) => s.theme);
  const [nodes, setNodes] = useState<AgentNodeType[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);

  // Keep the whole graph in view when nodes are added or removed.
  const flow = useRef<ReactFlowInstance<AgentNodeType, Edge> | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => flow.current?.fitView({ maxZoom: 1.1, padding: 0.04, duration: 0 }));
    return () => cancelAnimationFrame(frame);
  }, [nodes.length]);

  useEffect(() => {
    if (!spec) return;
    const graph = toGraph(spec);
    const auto = layout(graph);
    const root = `agent:${spec.identity.name}`;
    setNodes((previous) => graph.nodes.map((n) => {
      const [first, second = "", ...rest] = n.label.split("\n");
      return {
        id: n.id, type: "agent", selected: previous.find((p) => p.id === n.id)?.selected,
        data: { kind: second ? first : "", title: second || first, meta: rest.join(" "), root: n.id === root },
        position: spec.canvas?.positions?.[n.id] ?? auto[n.id],
      };
    }));
    setEdges(graph.edges.map((e) => ({ ...e, animated: e.label === "delegates", label: e.label === "delegates" ? undefined : e.label })));
  }, [project.files["agent.json"]]);

  if (!spec) return <p className="p-4 text-bad">agent.json is not valid. Fix it in the editor.</p>;

  const add = async (kind: string) => {
    if (kind === "step" && !spec.team.length) {
      await ask({ title: "Add a specialist first", detail: "Workflow steps are run by team members." });
      return;
    }
    const answer = await ask({
      title: `New ${kind}`, confirm: "Add",
      fields: [
        { name: "name", label: "Name (lowercase-with-hyphens)" },
        ...(kind === "server" ? [{ name: "url", label: "Streamable HTTP URL" }] : []),
      ],
    });
    const name = answer?.name.trim();
    if (!answer || !name) return;
    if (kind === "specialist") setSpec((s) => { s.team.push({ name, description: `${name} specialist`, instructions: `You are ${name}.`, tools: [], delegatesTo: [] }); });
    if (kind === "step") setSpec((s) => { (s.workflow ??= { steps: [] }).steps.push({ id: name, agent: s.team[0].name, dependsOn: [] }); });
    if (kind === "tool") setSpec((s) => { s.tools.push({ name, kind: "mcp", server: s.mcpServers[0]?.name ?? "", approval: "always" }); });
    if (kind === "server") setSpec((s) => { s.mcpServers.push({ name, url: answer.url }); });
    if (kind === "knowledge") {
      project.edit(`knowledge/${name}.md`, `# ${name}\n`);
      setSpec((s) => {
        s.knowledge.push({ name, path: `knowledge/${name}.md` });
        if (!s.tools.some((t) => t.name === "knowledge_search")) s.tools.push({ name: "knowledge_search", kind: "builtin" });
      });
    }
  };

  const connect = (c: Connection) => setSpec((s) => { if (c.source && c.target) setConnection(s, c.source, c.target, true); });

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-panel px-3 py-2">
        <span className="muted mr-1 font-medium">Add</span>
        {["specialist", "step", "tool", "server", "knowledge", "memory"].map((k) => {
          const [Glyph, hue] = KINDS[k];
          return (
            <Button key={k} size="sm" aria-label={`+ ${k}`} onClick={() => (k === "memory" ? setSpec((s) => { s.memory = { persistent: true, retentionDays: 30 }; }) : add(k))}>
              <Glyph size={15} weight="duotone" style={{ color: `var(--k-${hue})` }} />{k}
            </Button>
          );
        })}
      </div>
      <div className="min-h-0 flex-1">
        <ReactFlow
          nodes={nodes} edges={edges} nodeTypes={nodeTypes} forceColorMode={theme} fitView fitViewOptions={{ maxZoom: 1.1, padding: 0.04 }} minZoom={0.3} deleteKeyCode={["Delete", "Backspace"]}
          onNodesChange={(changes) => setNodes((n) => changes.applyTo(n) as AgentNodeType[])}
          onEdgesChange={(changes) => setEdges((e) => changes.applyTo(e))}
          onConnect={connect}
          onInit={(instance) => { flow.current = instance; }}
          onNodeClick={(_, n) => onSelect(n.id)}
          onPaneClick={() => onSelect(null)}
          onNodeDragStop={(_, n) => setSpec((s) => { s.canvas = { positions: { ...s.canvas?.positions, [n.id]: n.position } }; })}
          onDelete={({ nodes: gone, edges: cut }) => setSpec((s) => {
            cut.forEach((e) => setConnection(s, e.source, e.target, false));
            gone.forEach((n) => removeNode(s, n.id));
          })}>
          <Panel position="top-center"><p className="muted whitespace-nowrap rounded-full border border-line bg-panel px-3 py-1 text-xs">Drag between nodes to connect. Delete removes the selection.</p></Panel>
          <Background gap={22} size={1.5} /><Controls showInteractive={false} /><MiniMap pannable zoomable style={{ width: 150, height: 100 }} />
        </ReactFlow>
      </div>
    </div>
  );
}

/** Configuration panel for the selected node: edits the matching part of agent.json. */
export function NodeConfig({ project, id }: { project: Project; id: string }) {
  const { spec } = project;
  if (!spec) return null;
  const [kind, name] = [id.split(":")[0], id.slice(id.indexOf(":") + 1)];
  const part: any =
    kind === "tool" ? spec.tools.find((t) => t.name === name)
    : kind === "server" ? spec.mcpServers.find((s) => s.name === name)
    : kind === "step" ? spec.workflow?.steps.find((s) => s.id === name)
    : kind === "knowledge" ? spec.knowledge.find((k) => k.name === name)
    : id === "memory" ? spec.memory
    : id === "model" ? spec.intelligence
    : kind === "agent" && name !== spec.identity.name ? spec.team.find((m) => m.name === name)
    : kind === "agent" ? spec.identity
    : id === "input" ? (spec as any).inputSchema ?? null
    : (spec as any).outputSchema ?? null;

  const write = (value: any) => project.setSpec((s: Spec & Record<string, any>) => {
    const replace = <V,>(list: V[], match: (v: V) => boolean) => list.map((v) => (match(v) ? value : v));
    if (kind === "tool") s.tools = replace(s.tools, (t) => t.name === name);
    else if (kind === "server") s.mcpServers = replace(s.mcpServers, (t) => t.name === name);
    else if (kind === "step") s.workflow!.steps = replace(s.workflow!.steps, (t) => t.id === name);
    else if (kind === "knowledge") s.knowledge = replace(s.knowledge, (t) => t.name === name);
    else if (id === "memory") s.memory = value;
    else if (id === "model") s.intelligence = value;
    else if (kind === "agent" && name !== s.identity.name) s.team = replace(s.team, (t) => t.name === name);
    else if (kind === "agent") s.identity = value;
    else s[id === "input" ? "inputSchema" : "outputSchema"] = value;
  });

  return <JsonBox key={id} label={id} value={part ?? { type: "object" }} onChange={write} />;
}

function JsonBox({ label, value, onChange }: { label: string; value: unknown; onChange: (v: any) => void }) {
  const [text, setText] = useState(JSON.stringify(value, null, 2));
  const [error, setError] = useState("");
  return (
    <Field label={label}>
      <textarea className="field font-mono" rows={14} value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} />
      <Button size="sm" className="mt-1.5" onClick={() => {
        try { onChange(JSON.parse(text)); setError(""); } catch { setError("Not valid JSON."); }
      }}>Apply</Button>
      {error && <span className="ml-2 text-bad">{error}</span>}
    </Field>
  );
}
