import type { ModelTurn, Provider, ToolDef, ToolOutcome } from "../types.js";

/**
 * Model turns through the Claude Code CLI on the developer's machine (infrastructure/claude-bridge.mjs).
 * The CLI runs with its own tools off: it names the calls it wants in structured output, and this runtime
 * runs them, so approvals, limits and the sandbox apply exactly as with the API.
 */
export function claudeBridgeProvider(url: string, token = process.env.RUNTIME_TOKEN ?? ""): Provider {
  let calls = 0;
  return {
    user: (text) => ({ role: "user", content: text }),
    results: (outcomes: ToolOutcome[]) => [{
      role: "user",
      content: outcomes.map((o) => ({ type: "tool_result", tool_use_id: o.id, content: o.output, is_error: o.isError })),
    }],
    async turn({ system, history, tools, config, outputSchema, signal }): Promise<ModelTurn> {
      const first: any = history[0];
      const prompt = history.length === 1 && typeof first?.content === "string"
        ? first.content
        : `This is the conversation so far, one JSON message per line. Write the next assistant turn.\n${history.map((m) => JSON.stringify(m)).join("\n")}`;
      const response = await fetch(`${url}/v1/turn`, {
        method: "POST", signal,
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({
          system: tools.length ? `${system}\n\n${toolInstructions(tools, outputSchema)}` : system,
          prompt, model: config.model, effort: config.effort, maxOutputTokens: config.maxOutputTokens,
          schema: tools.length ? turnSchema(tools) : outputSchema,
        }),
      }).catch((error) => {
        signal.throwIfAborted();
        throw new Error(`Claude bridge unreachable at ${url}. Start it with: node infrastructure/claude-bridge.mjs (${error.message})`);
      });
      if (!response.ok) throw new Error(`Claude bridge refused the request (${response.status}). Check that it has the same RUNTIME_TOKEN.`);
      const result: any = await response.json();
      if (result.is_error) throw new Error(`Claude CLI: ${result.result ?? result.subtype}`);
      const structured = result.structured_output;
      if ((tools.length || outputSchema) && !structured) throw new Error("Claude CLI returned no structured output.");

      const text: string = tools.length ? structured.text ?? "" : outputSchema ? JSON.stringify(structured) : result.result ?? "";
      const toolCalls = (tools.length ? structured.tool_calls ?? [] : [])
        .map((c: any) => ({ id: `cli_${history.length}_${calls++}`, name: c.name, input: c.input ?? {} }));
      const u = result.usage ?? {};
      return {
        stop: result.stop_reason === "refusal" ? "refused" : result.stop_reason === "max_tokens" ? "truncated" : toolCalls.length ? "tool_use" : "end",
        text, toolCalls, model: config.model,
        usage: {
          inputTokens: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
          outputTokens: u.output_tokens ?? 0,
        },
        message: {
          role: "assistant",
          content: [...(text ? [{ type: "text", text }] : []), ...toolCalls.map((c: any) => ({ type: "tool_use", ...c }))],
        },
      };
    },
  };
}

const toolInstructions = (tools: ToolDef[], outputSchema?: object) => [
  "You can call the tools below. To call one, list it in tool_calls of your structured reply; it is run for you and",
  "the result arrives in the next turn. Leave tool_calls empty when you give your final answer in text.",
  ...(outputSchema ? [`The final answer in text must be JSON matching this schema: ${JSON.stringify(outputSchema)}`] : []),
  `<tools>\n${JSON.stringify(tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema })))}\n</tools>`,
].join("\n");

const turnSchema = (tools: ToolDef[]) => ({
  type: "object", required: ["text", "tool_calls"],
  properties: {
    text: { type: "string" },
    tool_calls: {
      type: "array",
      items: { type: "object", required: ["name", "input"], properties: { name: { enum: tools.map((t) => t.name) }, input: { type: "object" } } },
    },
  },
});
