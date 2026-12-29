import { test } from "node:test";
import assert from "node:assert/strict";
import { anthropicProvider } from "../providers/anthropic.js";

// Checks the request shape and response mapping against a fake SDK client. No API call is made.
test("anthropic adapter keeps content blocks and sends no unsupported parameters", async () => {
  let sent: any;
  const content = [{ type: "thinking", thinking: "", signature: "s" }, { type: "tool_use", id: "t1", name: "current_time", input: {} }];
  const fake: any = { beta: { messages: { stream: (params: any) => ((sent = params), {
    finalMessage: async () => ({ content, stop_reason: "tool_use", model: params.model, usage: { input_tokens: 3, output_tokens: 4 } }),
  }) } } };
  const provider = anthropicProvider(fake);
  const turn = await provider.turn({
    system: "s", history: [provider.user("hi")], signal: new AbortController().signal,
    tools: [{ name: "current_time", description: "d", inputSchema: { type: "object" } }],
    config: { provider: "anthropic", model: "claude-opus-5-6", effort: "medium", temperature: 0.5 },
  });
  assert.equal(turn.stop, "tool_use");
  assert.deepEqual(turn.message, { role: "assistant", content });
  assert.equal(sent.temperature, undefined);
  assert.equal(sent.thinking, undefined);
  assert.equal(sent.tool_choice, undefined);
  assert.deepEqual(sent.output_config, { effort: "medium" });
  assert.equal(sent.fallbacks, "default");
});
