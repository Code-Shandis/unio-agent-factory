import Anthropic from "@anthropic-ai/sdk";
import type { ModelTurn, Provider, ToolOutcome } from "../types.js";
import { claudeBridgeProvider } from "./claude-bridge.js";

// Models that accept server-side refusal fallbacks.
const FALLBACK_MODELS = /^claude-(fable-5|mythos-5|opus-5|sonnet-5-[56])/;

export function anthropicProvider(client?: Anthropic): Provider {
  // Local development without an API key: see infrastructure/claude-bridge.mjs.
  if (!client && process.env.CLAUDE_BRIDGE_URL) return claudeBridgeProvider(process.env.CLAUDE_BRIDGE_URL);
  const api = client ?? new Anthropic();
  return {
    user: (text) => ({ role: "user", content: text }),
    results: (outcomes: ToolOutcome[]) => [{
      role: "user",
      content: outcomes.map((o) => ({ type: "tool_result", tool_use_id: o.id, content: o.output, is_error: o.isError })),
    }],
    async turn({ system, history, tools, config, outputSchema, signal }): Promise<ModelTurn> {
      const outputConfig: Record<string, unknown> = {};
      if (config.effort) outputConfig.effort = config.effort;
      if (outputSchema) outputConfig.format = { type: "json_schema", schema: outputSchema };
      const params: Record<string, unknown> = {
        model: config.model,
        max_tokens: config.maxOutputTokens ?? 16_000,
        system,
        messages: history,
        ...(tools.length && { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema, eager_input_streaming: true })) }),
        ...(Object.keys(outputConfig).length && { output_config: outputConfig }),
        ...(FALLBACK_MODELS.test(config.model) && { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }),
      };
      const message: any = await api.beta.messages.stream(params as any, { signal }).finalMessage();
      const stops: Record<string, ModelTurn["stop"]> = {
        end_turn: "end", stop_sequence: "end", tool_use: "tool_use", pause_turn: "continue", max_tokens: "truncated", refusal: "refused",
      };
      return {
        stop: stops[message.stop_reason] ?? "truncated",
        text: message.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join(""),
        toolCalls: message.content.filter((b: any) => b.type === "tool_use").map((b: any) => ({ id: b.id, name: b.name, input: b.input })),
        usage: {
          inputTokens: message.usage.input_tokens + (message.usage.cache_read_input_tokens ?? 0) + (message.usage.cache_creation_input_tokens ?? 0),
          outputTokens: message.usage.output_tokens,
        },
        model: message.model,
        // Content goes back unchanged: thinking blocks must survive the tool loop.
        message: { role: "assistant", content: message.content },
      };
    },
  };
}
