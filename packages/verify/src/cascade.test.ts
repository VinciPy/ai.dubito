import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Frontmatter, type Memory } from "@ai-memory/core";
import { verifyMemory } from "./cascade.js";
import { hashText } from "./hash.js";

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
