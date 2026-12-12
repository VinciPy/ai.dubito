import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("dependências de parse", () => {
  it("web-tree-sitter e as gramáticas estão fixadas em versão exata", () => {
    const pkg = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")) as { dependencies: Record<string, string> };
    for (const name of ["web-tree-sitter", "tree-sitter-typescript", "tree-sitter-javascript", "tree-sitter-python"]) {
      expect(pkg.dependencies[name], name).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });
});
