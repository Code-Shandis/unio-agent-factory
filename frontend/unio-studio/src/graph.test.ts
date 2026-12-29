import { describe, expect, it } from "vitest";
import { removeNode, setConnection, toGraph, layout } from "./graph";
import type { Spec } from "./spec";

const spec = (): Spec => ({
  identity: { name: "root", description: "d", version: "1.0.0" },
  intelligence: { provider: "anthropic", model: "m" },
  tools: [{ name: "q", kind: "mcp", server: "db" }], mcpServers: [{ name: "db", url: "https://x" }],
  skills: [], knowledge: [], memory: { persistent: false, retentionDays: 30 }, limits: {},
  team: [{ name: "a", description: "d", instructions: "i", tools: [], delegatesTo: [] }, { name: "b", description: "d", instructions: "i", tools: [], delegatesTo: [] }],
});

describe("canvas", () => {
  it("projects the spec", () => {
    const g = toGraph(spec());
    expect(g.edges.map((e) => e.id)).toContain("server:db>tool:q");
    expect(g.edges.map((e) => e.id)).toContain("agent:root>agent:a");
  });
  it("writes connections back into the spec", () => {
    const s = spec();
    expect(setConnection(s, "tool:q", "agent:a", true)).toBe(true);
    expect(s.team[0].tools).toEqual(["q"]);
    expect(setConnection(s, "agent:a", "agent:b", true)).toBe(true);
    expect(s.team[0].delegatesTo).toEqual(["b"]);
    expect(setConnection(s, "model", "agent:a", true)).toBe(false);
  });
  it("removing a server removes its tools everywhere", () => {
    const s = spec();
    setConnection(s, "tool:q", "agent:a", true);
    removeNode(s, "server:db");
    expect(s.tools).toEqual([]);
    expect(s.team[0].tools).toEqual([]);
  });
});

describe("default layout", () => {
  it("gives every node of a team workflow its own position", () => {
    const spec: any = {
      identity: { name: "root" }, intelligence: { provider: "scripted", model: "x" }, memory: { persistent: true, retentionDays: 1 },
      tools: [{ name: "a" }, { name: "b" }], mcpServers: [], knowledge: [], team: [{ name: "one", tools: ["a"], delegatesTo: ["two"] }, { name: "two" }],
      workflow: { steps: [{ id: "s1", agent: "one" }, { id: "s2", agent: "two", dependsOn: ["s1"] }] },
    };
    const graph = toGraph(spec);
    const positions = layout(graph);
    expect(new Set(graph.nodes.map((n) => `${positions[n.id].x},${positions[n.id].y}`)).size).toBe(graph.nodes.length);
    expect(positions["step:s2"].x).toBeGreaterThan(positions["step:s1"].x);
  });
});
