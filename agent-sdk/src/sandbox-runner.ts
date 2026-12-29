import { createContext, Script } from "node:vm";

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => (raw += d));
process.stdin.on("end", async () => {
  const { source, input } = JSON.parse(raw);
  let reply: { output?: string; error?: string };
  try {
    const context = createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
    new Script("var module = { exports: {} };").runInContext(context);
    new Script(source, { filename: "tool.js" }).runInContext(context, { timeout: 5000 });
    // The input is parsed inside the context so the tool never holds an object from the host realm.
    const value = await new Script(`module.exports(JSON.parse(${JSON.stringify(JSON.stringify(input ?? null))}))`).runInContext(context, { timeout: 5000 });
    reply = { output: typeof value === "string" ? value : JSON.stringify(value ?? null) };
  } catch (e: any) {
    reply = { error: String(e?.message ?? e).slice(0, 500) };
  }
  process.stdout.write(JSON.stringify(reply));
});
