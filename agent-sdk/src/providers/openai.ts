import type { ModelConfig, ModelTurn, Provider, ToolOutcome } from "../types.js";

/** Chat Completions protocol: OpenAI, Azure OpenAI, Gemini's compatibility endpoint and local servers. */
function endpoint(config: ModelConfig, env = process.env): { url: string; headers: Record<string, string> } {
  const need = (name: string) => {
    if (!env[name]) throw new Error(`${name} is not configured on the runtime.`);
    return env[name]!;
  };
  const bearer = (key: string) => ({ authorization: `Bearer ${key}` });
  switch (config.provider) {
    case "openai":
      return { url: "https://api.openai.com/v1/chat/completions", headers: bearer(need("OPENAI_API_KEY")) };
    case "gemini":
      return { url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", headers: bearer(need("GEMINI_API_KEY")) };
    case "azure_openai":
      return { url: `${need("AZURE_OPENAI_ENDPOINT").replace(/\/$/, "")}/openai/v1/chat/completions`, headers: { "api-key": need("AZURE_OPENAI_API_KEY") } };
    default:
      return { url: `${need("LOCAL_MODEL_BASE_URL").replace(/\/$/, "")}/chat/completions`, headers: env.LOCAL_MODEL_API_KEY ? bearer(env.LOCAL_MODEL_API_KEY) : {} };
  }
}

export function openaiProvider(): Provider {
  return {
    user: (text) => ({ role: "user", content: text }),
    results: (outcomes: ToolOutcome[]) => outcomes.map((o) => ({ role: "tool", tool_call_id: o.id, content: o.output })),
    async turn({ system, history, tools, config, signal }): Promise<ModelTurn> {
      const { url, headers } = endpoint(config);
      const response = await fetch(url, {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({
          model: config.model,
          messages: [{ role: "system", content: system }, ...history],
          ...(tools.length && { tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema } })) }),
          [config.provider === "openai_compatible" ? "max_tokens" : "max_completion_tokens"]: config.maxOutputTokens ?? 4096,
          ...(config.temperature !== undefined && { temperature: config.temperature }),
          ...(config.outputFormat === "json" && { response_format: { type: "json_object" } }),
        }),
      });
      if (!response.ok) throw new Error(`Model provider returned HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`);
      const body: any = await response.json();
      const choice = body.choices?.[0];
      if (!choice) throw new Error("Model provider returned no choices.");
      const calls = (choice.message.tool_calls ?? []).map((c: any) => {
        let input: unknown = null;
        try { input = JSON.parse(c.function.arguments || "{}"); } catch { /* schema validation rejects null */ }
        return { id: c.id, name: c.function.name, input };
      });
      const stop: ModelTurn["stop"] = choice.finish_reason === "length" ? "truncated"
        : choice.finish_reason === "content_filter" ? "refused" : calls.length ? "tool_use" : "end";
      return {
        stop, text: choice.message.content ?? "", toolCalls: calls, model: body.model, message: choice.message,
        usage: { inputTokens: body.usage?.prompt_tokens ?? 0, outputTokens: body.usage?.completion_tokens ?? 0 },
      };
    },
  };
}
