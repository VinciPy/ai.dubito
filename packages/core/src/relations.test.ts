import { describe, expect, it } from "vitest";
import { Frontmatter, type Memory } from "./schema.js";
import { resolveForPath } from "./relations.js";

const mem = (meta: Record<string, unknown>): Memory => ({
  meta: Frontmatter.parse({ type: "convention", scope: "team", created: "2026-11-28", ...meta }),
  body: "",
  file: "",
});

describe("resolveForPath", () => {
  const jest = mem({ id: "tests-jest" });
  const vitest = mem({ id: "web-vitest", anchors: [{ glob: "packages/web/**" }], overrides: ["tests-jest"] });

  it("override esconde a global dentro do escopo", () => {
    expect(resolveForPath([jest, vitest], "packages/web/a.test.ts").map((m) => m.meta.id)).toEqual(["web-vitest"]);
  });
  it("fora do escopo a global segue valendo", () => {
    expect(resolveForPath([jest, vitest], "packages/api/a.ts").map((m) => m.meta.id)).toEqual(["tests-jest"]);
  });
  it("símbolo > path > glob, team > local", () => {
    const g = mem({ id: "g", anchors: [{ glob: "src/**" }] });
    const p = mem({ id: "p", scope: "local", anchors: [{ path: "src/a.ts" }] });
    const s = mem({ id: "s", anchors: [{ path: "src/a.ts", symbol: "f" }] });
    expect(resolveForPath([g, p, s], "src/a.ts").map((m) => m.meta.id)).toEqual(["s", "p", "g"]);
  });
});
