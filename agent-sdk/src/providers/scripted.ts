import type { ModelTurn, Provider, TraceEvent } from "../types.js";

/**
 * Deterministic provider for tests: plays turns from tests/script.json ({ "<agent>": [{text?, toolCalls?}] }).
 * It is NOT a model. The publishing pipeline refuses agents that use it.
 */
export function scriptedProvider(turns: { text?: string; toolCalls?: { name: string; input?: unknown }[] }[]): Provider {
  let played = 0;
  return {
    user: (text) => ({ role: "user", content: text }),
    results: (outcomes) => [{ role: "tool", content: outcomes }],
    async turn({ history }): Promise<ModelTurn> {
      const first: any = history.find((m: any) => m.role === "user");
      // A summarised history restarts the conversation, but the script carries on.
      const summarised = String(first?.content).includes("<summary_of_work_so_far>");
      const index = summarised ? played : history.filter((m: any) => m.role === "assistant").length;
      played = index + 1;
      const scripted = turns[index] ?? { text: `SCRIPTED: ${first?.content ?? ""}` };
      const toolCalls = (scripted.toolCalls ?? []).map((c, i) => ({ id: `call_${index}_${i}`, name: c.name, input: c.input ?? {} }));
      return {
        text: scripted.text ?? "", toolCalls, stop: toolCalls.length ? "tool_use" : "end",
        usage: { inputTokens: 10, outputTokens: 5 }, message: { role: "assistant", content: scripted.text ?? "" },
      };
    },
  };
}

/** Replays one agent's recorded model turns: no model calls. */
export function replayProvider(recording: TraceEvent[], agent: string): Provider {
  const recorded = recording.filter((e) => e.type === "model_response" && e.agent === agent).map((e) => e.data);
  return scriptedProvider(recorded.map((r) => ({ text: r.text, toolCalls: r.toolCalls })));
}
