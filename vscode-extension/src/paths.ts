/** Files from a server are untrusted: never let a path leave the workspace or touch editor and git settings. */
export function safeWorkspacePath(path: string): string {
  const parts = path.split("/");
  const bad = !/^[A-Za-z0-9._\-/]+$/.test(path) || path.startsWith("/") || parts.some((p) => p === ".." || p === "." || p === "")
    || parts.some((p) => p.toLowerCase() === ".git") || parts.includes(".vscode") || parts.includes("workflows");
  if (bad) throw new Error(`Refusing to write unsafe path '${path}'.`);
  return path;
}

/**
 * Where an exported workspace file belongs in the user's own `~/.copilot` folder, which VS Code reads in every
 * workspace. Only agents and skills move there; anything else (MCP settings, docs) stays workspace-only.
 */
export function userProfilePath(path: string): string | null {
  const match = /^\.github\/((?:agents|skills)\/.+)$/.exec(path);
  return match ? safeWorkspacePath(match[1]) : null;
}
