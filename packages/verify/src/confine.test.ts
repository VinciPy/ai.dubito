import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Check } from "@dubito/core";
import { data } from "./checks/data.js";
import { grep } from "./checks/grep.js";
import { jsonPath } from "./checks/jsonPath.js";
import { pathExists } from "./checks/pathExists.js";
import { symbolExists, symbolSignature } from "./checks/symbol.js";
import { MAX_FILE_BYTES, globInside, resolveInside } from "./confine.js";
import { setParseTimeout } from "./symbols.js";
import { hashAnchor, hashAnchorDetailed, hashSource, hashText } from "./hash.js";

/** Raiz do repo com um arquivo fora dela, um symlink de arquivo e um de diretório apontando para fora. */
async function fixture() {
  const base = await mkdtemp(join(tmpdir(), "aimem-conf-"));
  const root = join(base, "repo");
  const out = join(base, "outside");
  await mkdir(root);
  await mkdir(out);
  await writeFile(join(out, "secret.ts"), "export function leak() {}\n");
  await writeFile(join(out, "secret.json"), '{"k": "SEGREDO"}');
  await writeFile(join(out, "secret.csv"), "x\n1\n");
  await writeFile(join(root, "in.ts"), "export function ok() {}\n");
  await writeFile(join(root, "in.json"), '{"k": 1}');
  await symlink(join(out, "secret.ts"), join(root, "link.ts"));
  await symlink(out, join(root, "linkdir"));
  return { root, out };
}
const chk = (kind: string, target: string, extra: Record<string, unknown> = {}) => ({ kind, target, ...extra }) as Check;
const REASON = "caminho fora do repositório";

describe("resolveInside", () => {
  it("aceita dentro da raiz e recusa absoluto, .. e symlink que sai", async () => {
    const { root, out } = await fixture();
    expect(await resolveInside(root, "in.ts")).toBe(join(root, "in.ts"));
    expect(await resolveInside(root, "novo/ainda-nao-existe.ts")).toBe(join(root, "novo/ainda-nao-existe.ts"));
    expect(await resolveInside(root, join(out, "secret.ts"))).toBeNull();
    expect(await resolveInside(root, "../outside/secret.ts")).toBeNull();
    expect(await resolveInside(root, "a/../../outside/secret.ts")).toBeNull();
    expect(await resolveInside(root, "link.ts")).toBeNull();
    expect(await resolveInside(root, "linkdir/secret.ts")).toBeNull();
    expect(await resolveInside(root, "linkdir/ausente.ts")).toBeNull();
    expect(await globInside(root, "../outside/*")).toBeNull();
    expect(await globInside(root, "/etc/*")).toBeNull();
  });
});

describe("caminhos do frontmatter ficam dentro da raiz", () => {
  it("symbol-exists, symbol-signature e hashAnchor recusam caminho fora", async () => {
    const { root, out } = await fixture();
    for (const p of ["../outside/secret.ts", join(out, "secret.ts"), "link.ts", "linkdir/secret.ts"]) {
      const e = await symbolExists(chk("symbol-exists", `${p}#leak`), { root });
      expect(e, p).toMatchObject({ outcome: "unknown" });
      expect(e.reason).toContain(REASON);
      const s = await symbolSignature(chk("symbol-signature", `${p}#leak`, { expect: "()" }), { root });
      expect(s, p).toMatchObject({ outcome: "unknown" });
      expect(await hashAnchor(root, p, "leak"), p).toBeNull();
      expect(await hashAnchor(root, p), p).toBeNull();
    }
    expect(await hashAnchor(root, "in.ts", "ok")).toMatch(/^sha256:/);
  });

  it("grep, json-path e path-exists dão unknown fora da raiz", async () => {
    const { root } = await fixture();
    for (const r of [
      await grep(chk("grep", "../outside/*.ts::leak"), { root }),
      await jsonPath(chk("json-path", "../outside/secret.json#k"), { root }),
      await jsonPath(chk("json-path", "linkdir/secret.json#k"), { root }),
      await pathExists(chk("path-exists", "../outside/*"), { root }),
      await pathExists(chk("path-exists", "/etc/*"), { root }),
    ]) {
      expect(r.outcome).toBe("unknown");
      expect(r.reason).toContain(REASON);
    }
    expect((await grep(chk("grep", "*.ts::ok"), { root })).outcome).toBe("pass");
    expect((await jsonPath(chk("json-path", "in.json#k", { expect: 1 }), { root })).outcome).toBe("pass");
    expect((await pathExists(chk("path-exists", "in.ts"), { root })).outcome).toBe("pass");
  });

  it("grep e path-exists não seguem symlink para fora", async () => {
    const { root } = await fixture();
    // o symlink de arquivo e o de diretório não aparecem, então nada de fora é lido
    expect((await grep(chk("grep", "**/*.ts::leak"), { root })).outcome).toBe("fail");
    expect((await pathExists(chk("path-exists", "linkdir/*"), { root })).outcome).toBe("fail");
    expect((await pathExists(chk("path-exists", "link.ts"), { root })).outcome).toBe("fail");
    expect((await grep(chk("grep", "linkdir/*.ts::leak"), { root })).outcome).toBe("fail");
    const q = "select count(*) as v, count(*) as n from source";
    expect((await data(chk("data", "linkdir/secret.csv", { query: q, expect: { gt: 0 } }), { root })).outcome).toBe("unknown");
    expect(await hashSource(root, "linkdir/secret.csv")).toBeNull();
    expect(await hashSource(root, "link.ts")).toBeNull();
  });

  it("data e hashSource recusam glob fora da raiz", async () => {
    const { root } = await fixture();
    const q = "select count(*) as v, count(*) as n from source";
    for (const t of ["../outside/secret.csv", "/etc/passwd"]) {
      const r = await data(chk("data", t, { query: q, expect: { gt: 0 } }), { root });
      expect(r.outcome, t).toBe("unknown");
      expect(r.reason).toContain(REASON);
      expect(await hashSource(root, t), t).toBeNull();
    }
  });
});

describe("limites de tamanho e de tempo do parse", () => {
  it("arquivo acima de 2 MiB dá unknown nos checks symbol e null em hashAnchor, sem parse", async () => {
    const { root } = await fixture();
    await writeFile(join(root, "big.ts"), "export function f() {}\n" + "// x\n".repeat(MAX_FILE_BYTES / 5 + 10));
    await writeFile(join(root, "big.py"), "def f(): pass\n" + "# x\n".repeat(MAX_FILE_BYTES / 4 + 10));
    for (const f of ["big.ts", "big.py"]) {
      const e = await symbolExists(chk("symbol-exists", `${f}#f`), { root });
      expect(e, f).toMatchObject({ outcome: "unknown" });
      expect(e.reason).toContain("arquivo grande demais para o parse");
      const s = await symbolSignature(chk("symbol-signature", `${f}#f`, { expect: "()" }), { root });
      expect(s.reason).toContain("arquivo grande demais para o parse");
      expect(await hashAnchor(root, f, "f"), f).toBeNull();
    }
    await writeFile(join(root, "edge.ts"), "x".repeat(MAX_FILE_BYTES));
    expect(await hashAnchor(root, "edge.ts")).toMatch(/^sha256:/);
  });

  it("parse que passa do tempo dá unknown nos checks e null em hashAnchor", async () => {
    const { root } = await fixture();
    await writeFile(join(root, "slow.ts"), "export function f() {}\n" + "const a = [1, 2, 3].map((x) => x * 2);\n".repeat(20000));
    setParseTimeout(0);
    try {
      const e = await symbolExists(chk("symbol-exists", "slow.ts#f"), { root });
      expect(e).toMatchObject({ outcome: "unknown" });
      expect(e.reason).toContain("tempo de parse excedido");
      expect((await symbolSignature(chk("symbol-signature", "slow.ts#f", { expect: "()" }), { root })).reason).toContain("tempo de parse excedido");
      expect(await hashAnchor(root, "slow.ts", "f")).toBeNull();
    } finally {
      setParseTimeout(null);
    }
    expect((await symbolExists(chk("symbol-exists", "slow.ts#f"), { root })).outcome).toBe("pass");
  });
});

describe("AC 14: hash sem símbolo não tem limite de tamanho", () => {
  it("arquivo acima de 2 MiB sem símbolo ou em extensão não suportada dá o hash do arquivo inteiro; com símbolo dá null com motivo", async () => {
    const { root } = await fixture();
    const body = "export function f() {}\n" + "// x\n".repeat(MAX_FILE_BYTES / 5 + 10) + "const k = 1;\n";
    await writeFile(join(root, "huge.ts"), body);
    await writeFile(join(root, "huge.go"), body);
    expect(await hashAnchor(root, "huge.ts")).toBe(hashText(body));
    expect(await hashAnchor(root, "huge.go", "f")).toBe(hashText(body));
    const d = await hashAnchorDetailed(root, "huge.ts", "f");
    expect(d.hash).toBeNull();
    expect(d.reason).toContain("arquivo grande demais para o parse");
  });
});

describe("symlink de arquivo para dentro da raiz", () => {
  it("é aceito por path-exists, grep e hashSource; para fora é descartado; quebrado não lança", async () => {
    const { root } = await fixture();
    await mkdir(join(root, "real"));
    await writeFile(join(root, "real/x.ts"), "export const n: number = 1;\n");
    await symlink(join(root, "real/x.ts"), join(root, "lnk.ts"));
    await symlink("../outside/secret.ts", join(root, "lnkout.ts"));
    await symlink(join(root, "nao-existe.ts"), join(root, "quebrado.ts"));
    expect((await pathExists(chk("path-exists", "lnk.ts"), { root })).outcome).toBe("pass");
    expect((await grep(chk("grep", "lnk.ts:::\\s*number"), { root })).outcome).toBe("pass");
    expect((await grep(chk("grep", "lnk.ts:::\\s*number", { expect: "absent" }), { root })).outcome).toBe("fail");
    expect((await grep(chk("grep", "lnk.ts:::\\s*string", { expect: "absent" }), { root })).outcome).toBe("pass");
    expect(await hashSource(root, "lnk.ts")).toMatch(/^sha256:/);
    expect(await globInside(root, "*.ts", { onlyFiles: true })).toEqual(["in.ts", "lnk.ts"]);
    expect(await globInside(root, "lnkout.ts")).toEqual([]);
    expect(await hashSource(root, "lnkout.ts")).toBeNull();
    expect((await pathExists(chk("path-exists", "lnkout.ts"), { root })).outcome).toBe("fail");
    expect(await globInside(root, "quebrado.ts")).toEqual([]);
    expect(await globInside(root, "quebrado.ts", { onlyFiles: false })).toEqual(["quebrado.ts"]);
    expect((await grep(chk("grep", "quebrado.ts:::x"), { root })).outcome).toBe("fail");
  });
});
