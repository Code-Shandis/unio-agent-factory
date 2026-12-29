import { context, trace, SpanStatusCode, type Span } from "@opentelemetry/api";
import type { TraceEvent } from "./types.js";

/** Tracing is off unless OTEL_EXPORTER_OTLP_ENDPOINT is set. */
export async function startTelemetry(): Promise<void> {
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT) return;
  const { NodeSDK } = await import("@opentelemetry/sdk-node");
  const { OTLPTraceExporter } = await import("@opentelemetry/exporter-trace-otlp-http");
  new NodeSDK({ serviceName: process.env.OTEL_SERVICE_NAME || "unio-agent-runtime", traceExporter: new OTLPTraceExporter() }).start();
}

/** Turns a run's trace events into spans. Only names and counts are recorded: never prompts or tool data. */
export function runTracer(runId: string) {
  const tracer = trace.getTracer("unio-agent-runtime");
  const root = tracer.startSpan("agent.run", { attributes: { "unio.run_id": runId } });
  const parent = trace.setSpan(context.active(), root);
  const open = new Map<string, Span>();
  const begin = (key: string, name: string, attributes: Record<string, string>) => open.set(key, tracer.startSpan(name, { attributes }, parent));
  return {
    event(e: TraceEvent) {
      if (e.type === "model_request") begin(`model:${e.agent}`, "gen_ai.request", { "gen_ai.request.model": String(e.data.model), "unio.agent": e.agent });
      if (e.type === "model_response") {
        const span = open.get(`model:${e.agent}`);
        span?.setAttributes({ "gen_ai.usage.input_tokens": e.data.usage.inputTokens, "gen_ai.usage.output_tokens": e.data.usage.outputTokens });
        span?.end();
      }
      if (e.type === "tool_call") begin(`tool:${e.data.id}`, "agent.tool", { "unio.tool": String(e.data.name), "unio.agent": e.agent });
      if (e.type === "tool_result") {
        const span = open.get(`tool:${e.data.id}`);
        if (e.data.isError) span?.setStatus({ code: SpanStatusCode.ERROR });
        span?.end();
      }
    },
    end(status: string) {
      root.setAttribute("unio.status", status);
      if (status === "failed") root.setStatus({ code: SpanStatusCode.ERROR });
      root.end();
    },
  };
}
