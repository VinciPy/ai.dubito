import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const pkg = (p: string) => fileURLToPath(new URL(`./packages/${p}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@dubito/core": pkg("core"),
      "@dubito/verify": pkg("verify"),
      "@dubito/ingest": pkg("ingest"),
    },
  },
  test: { include: ["packages/*/src/**/*.test.ts"] },
});
