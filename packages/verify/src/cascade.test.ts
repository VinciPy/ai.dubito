import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Frontmatter, type Memory } from "@ai-memory/core";
import { refreshVerified, verifyMemory } from "./cascade.js";
import { hashAnchor, hashText } from "./hash.js";

const mem = (meta: Record<string, unknown>): Memory => ({
  meta: Frontmatter.parse({ id: "m", type: "env-fact", scope: "team", created: "2026-11-28", ...meta }),
  body: "",
  file: "",
});

describe("verifyMemory", async () => {
  const root = await mkdtemp(join(tmpdir(), "aimem-"));
  await writeFile(join(root, "package.json"), JSON.stringify({ scripts: { lint: "eslint ." } }));
  await writeFile(join(root, "a.ts"), "export const x = 1 // novo");

  it("fail com motivo concreto quando o script sumiu", async () => {
    const r = await verifyMemory(mem({ checks: [{ kind: "json-path", target: "package.json#scripts.test" }] }), { root });
    expect(r.next).toBe("stale");
    expect(r.results[0]!.result.reason).toMatch(/scripts.test/);
  });
  it("hash mudou e nenhum check decisório → suspect", async () => {
    const r = await verifyMemory(mem({ anchors: [{ path: "a.ts", hash: hashText("export const x = 0") }] }), { root });
    expect(r.next).toBe("suspect");
  });
  it("comentário não muda o hash", async () => {
    const r = await verifyMemory(mem({ anchors: [{ path: "a.ts", hash: hashText("export const x = 1") }] }), { root });
    expect(r.hashChanged).toBe(false);
  });
});

describe("refreshVerified", async () => {
  const root = await mkdtemp(join(tmpdir(), "aimem-rv-"));
  await writeFile(join(root, "a.ts"), "export const x = 2;");
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: root, encoding: "utf8" }).trim();
  git("init", "-q");
  git("add", ".");
  git("commit", "-qm", "init");
  const old = hashText("export const x = 1;");
  const pass = { kind: "path-exists", target: "a.ts" };

  it("pass com âncora mudada grava hash e verified", async () => {
    const m = mem({ anchors: [{ path: "a.ts", hash: old }], checks: [pass] });
    const r = await verifyMemory(m, { root });
    expect(await refreshVerified(r, { root })).toBe(true);
    expect((m.meta.anchors[0] as { hash?: string }).hash).toBe(await hashAnchor(root, "a.ts"));
    expect(m.meta.verified).toEqual({ at: new Date().toISOString().slice(0, 10), commit: git("rev-parse", "HEAD"), by: "deterministic" });
  });
  it("fail, sem pass ou hash igual não mudam nada", async () => {
    const cases = [
      mem({ anchors: [{ path: "a.ts", hash: old }], checks: [pass, { kind: "path-exists", target: "nada.ts" }] }),
      mem({ anchors: [{ path: "a.ts", hash: old }] }),
      mem({ anchors: [{ path: "a.ts", hash: old }], checks: [{ kind: "data", target: "nada.csv", query: "select 1 as v, 1 as n", expect: { gt: 0 } }] }),
      mem({ anchors: [{ path: "a.ts", hash: await hashAnchor(root, "a.ts") }], checks: [pass] }),
    ];
    for (const m of cases) {
      const before = structuredClone(m.meta);
      const r = await verifyMemory(m, { root });
      expect(await refreshVerified(r, { root })).toBe(false);
      expect(m.meta.anchors).toEqual(before.anchors);
      expect(m.meta.verified).toEqual(before.verified);
    }
  });
  it("âncora sem hash não é regravada", async () => {
    const m = mem({ anchors: [{ path: "a.ts" }], checks: [pass] });
    expect(await refreshVerified(await verifyMemory(m, { root }), { root })).toBe(false);
    expect(m.meta.anchors).toEqual([{ path: "a.ts" }]);
    expect(m.meta.verified).toBeUndefined();
  });
});
