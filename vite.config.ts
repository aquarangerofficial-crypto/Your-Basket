import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  worker: { format: "es" },
  build: { outDir: "dist/site", chunkSizeWarningLimit: 900 },
  server: { port: 5173, proxy: { "/api": { target: "http://localhost:3000" } } },
  test: {
    projects: [
      { extends: true, test: { name: "site", environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] } },
      { test: { name: "server", environment: "node", include: ["server/**/*.test.ts"], testTimeout: 20_000, hookTimeout: 30_000 } },
    ],
  },
});
