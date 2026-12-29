/** Splits server-sent event text into events, keeping any unfinished tail. */
export function parseEvents(buffer: string): { events: { event: string; data: string }[]; rest: string } {
  const blocks = buffer.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events = blocks.flatMap((block) => {
    const lines = block.split("\n");
    const event = lines.find((l) => l.startsWith("event: "))?.slice(7);
    const data = lines.find((l) => l.startsWith("data: "))?.slice(6);
    return event && data ? [{ event, data }] : [];
  });
  return { events, rest };
}

/** Follows one execution's trace. fetch is used because EventSource cannot send the Authorization header. */
export async function follow(id: string, token: string | null, signal: AbortSignal, onTrace: (event: unknown) => void) {
  const response = await fetch(`/api/v1/executions/${id}/stream`, { headers: { authorization: `Bearer ${token}` }, signal });
  if (!response.ok || !response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    const parsed = parseEvents(buffer + value);
    buffer = parsed.rest;
    for (const e of parsed.events) if (e.event === "trace") onTrace(JSON.parse(e.data));
  }
}
