import { describe, expect, it } from "vitest";
import { parseEvents } from "./stream";

describe("server-sent events", () => {
  it("keeps an unfinished event for the next chunk and ignores comments", () => {
    const first = parseEvents(': keep-alive\n\nevent: trace\ndata: {"seq":1}\n\nevent: tra');
    expect(first.events).toEqual([{ event: "trace", data: '{"seq":1}' }]);
    expect(parseEvents(`${first.rest}ce\ndata: {"seq":2}\n\n`).events).toEqual([{ event: "trace", data: '{"seq":2}' }]);
  });
});
