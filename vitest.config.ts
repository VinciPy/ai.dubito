import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const pkg = (p: string) => fileURLToPath(new URL(`./packages/${p}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@ai-memory/core": pkg("core"),
      "@ai-memory/verify": pkg("verify"),
      "@ai-memory/ingest": pkg("ingest"),
    },
  },
  test: { include: ["packages/*/src/**/*.test.ts"] },
});
