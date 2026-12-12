import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Check } from "@dubito/core";
import { jsonPath } from "./checks/jsonPath.js";
import { symbolExists, symbolSignature } from "./checks/symbol.js";
import { setLanguageLoader } from "./symbols.js";

const chk = (kind: string, target: string, extra: Record<string, unknown> = {}) => ({ kind, target, ...extra }) as Check;
const PKG = join(import.meta.dirname, "..");
afterEach(() => setLanguageLoader(null));

describe("motivos não vazam conteúdo nem caminhos", () => {
  it("a assinatura ecoada em symbol-signature é truncada a 200 caracteres", async () => {
    const root = await mkdtemp(join(tmpdir(), "aimem-rsn-"));
    const params = Array.from({ length: 80 }, (_, i) => `p${i}: number`).join(", ");
    await writeFile(join(root, "a.ts"), `export function f(${params}) {}\n`);
    const r = await symbolSignature(chk("symbol-signature", "a.ts#f", { expect: "()" }), { root });
    expect(r.outcome).toBe("fail");
    expect(r.reason).toContain("…");
    expect(r.reason).not.toContain("p79");
    expect(r.reason!.length).toBeLessThan(300);
  });

  it("erro de gramática sai sem caminho absoluto, com <pkg> no lugar da raiz do pacote, em até 200 caracteres", async () => {
    const root = await mkdtemp(join(tmpdir(), "aimem-rsn-"));
    await writeFile(join(root, "a.ts"), "export function f() {}\n");
    setLanguageLoader(async () => {
      throw new Error(`ENOENT: open '${PKG}/node_modules/x/a.wasm' e '/home/outro/segredo/b.wasm' ${"z".repeat(400)}`);
    });
    const r = await symbolExists(chk("symbol-exists", "a.ts#f"), { root });
    expect(r.outcome).toBe("unknown");
    expect(r.reason).toContain("<pkg>/node_modules/x/a.wasm");
    expect(r.reason).not.toContain(PKG);
    expect(r.reason).not.toContain("/home/");
    expect(r.reason).not.toContain("segredo");
    expect(r.reason!.length).toBeLessThan(300);
  });

  it("json-path trunca o valor lido a 200 caracteres", async () => {
    const root = await mkdtemp(join(tmpdir(), "aimem-rsn-"));
    await writeFile(join(root, "c.json"), JSON.stringify({ k: "SEGREDO".repeat(100) }));
    const r = await jsonPath(chk("json-path", "c.json#k", { expect: "x" }), { root });
    expect(r.outcome).toBe("fail");
    expect(r.reason).toContain("…");
    expect(r.reason!.length).toBeLessThan(300);
    expect(r.reason).not.toContain("SEGREDO".repeat(40));
  });
});
