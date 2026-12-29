import { defineConfig } from "@playwright/test";

// Runs against a running stack (docker compose) using the locally installed Edge.
export default defineConfig({
  testDir: "e2e",
  use: { baseURL: process.env.STUDIO_URL ?? "http://127.0.0.1:5180", channel: process.env.BROWSER_CHANNEL ?? "msedge", viewport: { width: 1440, height: 900 } },
});
