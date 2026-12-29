import { build } from "esbuild";
import "./gen-manifest.mjs";

await build({ entryPoints: ["src/extension.ts"], bundle: true, platform: "node", format: "cjs", external: ["vscode"], outfile: "dist/extension.js" });
// The MCP server ships inside the extension.
await build({
  entryPoints: ["../mcp-server/src/server.ts"], bundle: true, platform: "node", format: "esm", outfile: "dist/mcp-server.mjs",
  nodePaths: ["../mcp-server/node_modules"], banner: { js: "import{createRequire}from'node:module';const require=createRequire(import.meta.url);" },
});
