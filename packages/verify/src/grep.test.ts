import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Check } from "@dubito/core";
import { MAX_FILE_BYTES } from "./confine.js";
import { grep, hasNestedQuantifier } from "./checks/grep.js";

const run = (root: string, target: string, expect?: string) => grep({ kind: "grep", target, ...(expect ? { expect } : {}) } as Check, { root });
const REASON = "padrão inválido ou grande demais";

describe("grep contra ReDoS (mitigação)", () => {
  it("rejeita quantificador aninhado óbvio e padrão longo, mas aceita padrões comuns", async () => {
    const root = await mkdtemp(join(tmpdir(), "aimem-grep-"));
    await writeFile(join(root, "a.ts"), "const total: number = 1;\n" + "a".repeat(40) + "!\n");
    for (const bad of ["(a+)+$", "(a*)*b", "(a+)*c", "(x|a+){2,}y", "((a+))+", "(?:a+)+"]) {
      expect(hasNestedQuantifier(bad), bad).toBe(true);
      const r = await run(root, `*.ts::${bad}`);
      expect(r.outcome, bad).toBe("unknown");
      expect(r.reason).toContain(REASON);
    }
    const long = await run(root, `*.ts::${"a".repeat(201)}`);
    expect(long).toMatchObject({ outcome: "unknown" });
    expect(long.reason).toContain(REASON);
    expect((await run(root, "*.ts::(")).reason).toContain(REASON); // regex inválida
    for (const ok of [": number", "(foo|bar)+", "a+b*", "\\(a\\+\\)\\+", "[+*]+", "(ab)?c"]) expect(hasNestedQuantifier(ok), ok).toBe(false);
    expect((await run(root, "*.ts::: number")).outcome).toBe("pass");
    expect((await run(root, `*.ts::${"a".repeat(200)}`)).reason ?? "").not.toContain(REASON); // 200 ainda vale
  });

  it("aceita grupo repetido com separador literal obrigatório e barra o que o separador opcional deixa perigoso", async () => {
    const root = await mkdtemp(join(tmpdir(), "aimem-grep-"));
    await writeFile(join(root, "v.txt"), "version 1.22.3\n");
    for (const ok of ["(\\d+\\.)+\\d+", "(\\d+,)*\\d+", "(?:\\w+-)+\\w+", "(a+b)+", "(a+)?b"]) {
      expect(hasNestedQuantifier(ok), ok).toBe(false);
    }
    expect((await run(root, "*.txt::(\\d+\\.)+\\d+")).outcome).toBe("pass");
    for (const bad of ["(a+)+$", "(a*)*", "(\\w+\\s?)+$", "(\\w+\\s*)+x", "(a|b+){2,}", "(a+b?)*", "((a+))+", "(?:a+)+"]) {
      expect(hasNestedQuantifier(bad), bad).toBe(true);
      const r = await run(root, `*.txt::${bad}`);
      expect(r.outcome, bad).toBe("unknown");
      expect(r.reason).toContain(REASON);
    }
  });

  it("pula arquivo acima de 2 MiB e avisa no motivo", async () => {
    const root = await mkdtemp(join(tmpdir(), "aimem-grep-"));
    await writeFile(join(root, "big.txt"), "needle\n" + "x".repeat(MAX_FILE_BYTES));
    await writeFile(join(root, "small.txt"), "nothing\n");
    const r = await run(root, "*.txt::needle");
    expect(r.outcome).toBe("fail");
    expect(r.reason).toContain("1 arquivo(s) acima de 2 MiB pulados");
    const ok = await run(root, "*.txt::needle", "absent");
    expect(ok.outcome).toBe("pass");
    expect(ok.reason).toContain("pulados");
  });
});
