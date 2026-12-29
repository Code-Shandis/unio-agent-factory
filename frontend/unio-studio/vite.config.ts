import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwind()],
  test: { include: ["src/**/*.test.ts"] },
  server: { proxy: { "/api": "http://localhost:8080" } },
});
