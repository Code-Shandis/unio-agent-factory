// Writes contributes.languageModelTools from the shared operation list, so the two cannot drift.
import { readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const out = await build({ entryPoints: ["../mcp-server/src/client.ts"], bundle: true, format: "esm", platform: "node", write: false });
const { operations, inputSchema } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
const manifest = JSON.parse(readFileSync("package.json", "utf8"));
manifest.contributes.languageModelTools = operations.map((op) => ({
  name: op.name,
  displayName: op.name.replace("unio_", "UNIO: ").replaceAll("_", " "),
  toolReferenceName: op.name,
  canBeReferencedInPrompt: true,
  modelDescription: op.description,
  userDescription: op.description,
  tags: ["unio"],
  inputSchema: inputSchema(op),
}));
writeFileSync("package.json", `${JSON.stringify(manifest, null, 2)}\n`);
