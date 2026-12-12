import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { Frontmatter, loadAll, type Memory } from "@dubito/core";
import { add } from "../../cli/src/commands.js";
import { refreshVerified, verifyMemory } from "./cascade.js";
import { hashAnchor, hashAnchorDetailed, hashText } from "./hash.js";
import { MAX_FILE_BYTES } from "./confine.js";
import { setLanguageLoader } from "./symbols.js";

async function repo(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "aimem-symh-"));
  for (const [f, src] of Object.entries(files)) await writeFile(join(root, f), src);
  return root;
}
const mem = (meta: Record<string, unknown>): Memory => ({
  meta: Frontmatter.parse({ id: "m", type: "env-fact", scope: "team", created: "2026-11-28", ...meta }),
  body: "",
  file: "",
});

const TS = (charge: string, refund: string) =>
  `export function charge(a: number) {\n  return a ${charge} 1;\n}\n\nexport function refund(a: number) {\n  return a ${refund} 2;\n}\n`;
const PY = (charge: string, refund: string) =>
  `def charge(a):\n    return a ${charge} 1\n\n\ndef refund(a):\n    return a ${refund} 2\n`;

describe("hashAnchor", () => {
  it("muda só quando o corpo do símbolo muda", async () => {
    for (const [f, mk] of [["a.ts", TS], ["a.py", PY]] as const) {
      const root = await repo({ [f]: mk("+", "*") });
      const base = await hashAnchor(root, f, "charge");
      expect(base, f).toMatch(/^sha256:/);

      await writeFile(join(root, f), mk("+", "/")); // outra função
      expect(await hashAnchor(root, f, "charge"), `${f} refund`).toBe(base);

      const reformatted =
        f === "a.ts"
          ? TS("+", "*").replace("return a + 1;", "// soma\n    return   a+1;")
          : PY("+", "*").replace("return a + 1", "# soma\n    return   a+1");
      await writeFile(join(root, f), reformatted);
      expect(await hashAnchor(root, f, "charge"), `${f} formato`).toBe(base);

      await writeFile(join(root, f), mk("-", "*")); // corpo do símbolo
      expect(await hashAnchor(root, f, "charge"), `${f} corpo`).not.toBe(base);
    }
  });

  it("export não entra no hash e decorator entra", async () => {
    const root = await repo({ "a.ts": "export function charge(a: number) { return a }\n", "a.py": "def charge(a):\n    return a\n" });
    const ts = await hashAnchor(root, "a.ts", "charge");
    await writeFile(join(root, "a.ts"), "function charge(a: number) { return a }\n");
    expect(await hashAnchor(root, "a.ts", "charge")).toBe(ts);

    const py = await hashAnchor(root, "a.py", "charge");
    await writeFile(join(root, "a.py"), "@cached\ndef charge(a):\n    return a\n");
    expect(await hashAnchor(root, "a.py", "charge")).not.toBe(py);
  });

  it("símbolo ausente devolve null", async () => {
    const root = await repo({ "a.ts": TS("+", "*"), "a.py": PY("+", "*") });
    expect(await hashAnchor(root, "a.ts", "nada")).toBeNull();
    expect(await hashAnchor(root, "a.py", "nada")).toBeNull();
  });

  it("sem símbolo ou extensão não suportada usa o arquivo inteiro", async () => {
    const src = TS("+", "*");
    const go = "func charge() {}\nfunc refund() {}\n";
    const root = await repo({ "a.ts": src, "a.go": go });
    expect(await hashAnchor(root, "a.ts")).toBe(hashText(src));
    expect(await hashAnchor(root, "a.go", "charge")).toBe(hashText(go));
  });
});

describe("add", () => {
  it("âncora com símbolo ausente fica sem hash e avisa", async () => {
    const root = await repo({ "a.ts": TS("+", "*") });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await add(root, "env-fact", { scope: "team", text: "charge soma 1", anchor: ["a.ts#nada", "a.ts#charge"], check: [], tag: [], evidence: [] });
      const [m] = await loadAll(root);
      const [missing, ok] = m!.meta.anchors as Array<{ path: string; symbol?: string; hash?: string }>;
      expect(missing).toEqual({ path: "a.ts", symbol: "nada" });
      expect(ok!.hash).toBe(await hashAnchor(root, "a.ts", "charge"));
      expect(warn.mock.calls.flat().join(" ")).toContain("a.ts#nada não existe; âncora sem hash");
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe("add com gramática indisponível", () => {
  it("não grava hash de arquivo inteiro na âncora com símbolo", async () => {
    setLanguageLoader(async () => {
      throw new Error("wasm quebrado");
    });
    const root = await repo({ "a.ts": TS("+", "*") });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await add(root, "env-fact", { scope: "team", text: "charge soma 1", anchor: ["a.ts#charge", "a.ts"], check: [], tag: [], evidence: [] });
      const [m] = await loadAll(root);
      const [sym, file] = m!.meta.anchors as Array<{ hash?: string }>;
      expect(sym!.hash).toBeUndefined();
      expect(file!.hash).toMatch(/^sha256:/);
    } finally {
      vi.restoreAllMocks();
      setLanguageLoader(null);
    }
  });
});

describe("aviso do add por motivo", () => {
  let n = 0;
  const addAnchor = async (root: string, anchor: string) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await add(root, "env-fact", { scope: "team", text: `texto distinto numero ${++n} para ${anchor}`, anchor: [anchor], check: [], tag: [], evidence: [] });
      return warn.mock.calls.flat().join(" ");
    } finally {
      vi.restoreAllMocks();
    }
  };

  it("hashAnchorDetailed dá hash, ausência sem motivo e falha com motivo; hashAnchor segue igual", async () => {
    const root = await repo({ "a.ts": TS("+", "*") });
    await writeFile(join(root, "big.ts"), "export function f() {}\n" + "// x\n".repeat(MAX_FILE_BYTES / 5 + 10));
    expect((await hashAnchorDetailed(root, "a.ts", "charge")).hash).toBe(await hashAnchor(root, "a.ts", "charge"));
    expect(await hashAnchorDetailed(root, "a.ts", "nada")).toEqual({ hash: null });
    expect(await hashAnchorDetailed(root, "ausente.ts", "f")).toEqual({ hash: null });
    expect(await hashAnchorDetailed(root, "../x.ts", "f")).toEqual({ hash: null, reason: "caminho fora do repositório" });
    expect(await hashAnchorDetailed(root, "big.ts", "f")).toEqual({ hash: null, reason: "arquivo grande demais para o parse" });
    expect(await hashAnchor(root, "big.ts", "f")).toBeNull();
  });

  it("símbolo ausente mantém o texto antigo; falha de gramática, tamanho e caminho citam o motivo", async () => {
    const root = await repo({ "a.ts": TS("+", "*") });
    await writeFile(join(root, "big.ts"), "export function f() {}\n" + "// x\n".repeat(MAX_FILE_BYTES / 5 + 10));
    expect(await addAnchor(root, "a.ts#nada")).toContain("a.ts#nada não existe; âncora sem hash");
    expect(await addAnchor(root, "big.ts#f")).toContain("big.ts#f: não foi possível calcular o hash (arquivo grande demais para o parse); âncora sem hash");
    expect(await addAnchor(root, "../fora.ts#f")).toContain("não foi possível calcular o hash (caminho fora do repositório); âncora sem hash");
    setLanguageLoader(async () => {
      throw new Error("wasm quebrado");
    });
    try {
      const w = await addAnchor(root, "a.ts#charge");
      expect(w).toContain("a.ts#charge: não foi possível calcular o hash (wasm quebrado); âncora sem hash");
      expect(w).not.toContain("não existe");
    } finally {
      setLanguageLoader(null);
    }
  });
});

describe("migração", () => {
  it("hash antigo do arquivo intocado conta como não mudado", async () => {
    const src = TS("+", "*");
    const root = await repo({ "a.ts": src });
    const anchors = [{ path: "a.ts", symbol: "charge", hash: hashText(src) }];
    const m = mem({ status: "active", anchors });
    const r = await verifyMemory(m, { root });
    expect(r.hashChanged).toBe(false);
    expect(r.next).toBe("active");

    await writeFile(join(root, "a.ts"), TS("+", "/"));
    const r2 = await verifyMemory(mem({ status: "active", anchors }), { root });
    expect(r2.hashChanged).toBe(true);
  });

  it("símbolo ausente não herda o hash antigo do arquivo", async () => {
    const src = TS("+", "*");
    const root = await repo({ "a.ts": src });
    const m = mem({ status: "active", anchors: [{ path: "a.ts", symbol: "nada", hash: hashText(src) }] });
    expect((await verifyMemory(m, { root })).hashChanged).toBe(true);
  });

  it("--fix grava o hash do símbolo uma vez", async () => {
    const src = TS("+", "*");
    const root = await repo({ "a.ts": src });
    const git = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: root, encoding: "utf8" }).trim();
    git("init", "-q");
    git("add", ".");
    git("commit", "-qm", "init");
    const m = mem({
      status: "active",
      anchors: [{ path: "a.ts", symbol: "charge", hash: hashText(src) }],
      checks: [{ kind: "symbol-exists", target: "a.ts#charge" }],
    });
    const r = await verifyMemory(m, { root });
    expect(await refreshVerified(r, { root })).toBe(true);
    expect((m.meta.anchors[0] as { hash?: string }).hash).toBe(await hashAnchor(root, "a.ts", "charge"));
    expect(m.meta.verified).toEqual({ at: new Date().toISOString().slice(0, 10), commit: git("rev-parse", "HEAD"), by: "deterministic" });

    const before = JSON.stringify(m.meta);
    const again = await verifyMemory(m, { root });
    expect(await refreshVerified(again, { root })).toBe(false);
    expect(JSON.stringify(m.meta)).toBe(before);
  });
});

describe("hashAnchor com vários declaradores", () => {
  it("mudar um declarador vizinho não muda o hash do símbolo", async () => {
    const mk = (a: string, c: string) => `const a = ${a}, charge = (x: number) => x + ${c};\n`;
    const root = await repo({ "a.ts": mk("1", "1") });
    const base = await hashAnchor(root, "a.ts", "charge");
    expect(base).toMatch(/^sha256:/);
    await writeFile(join(root, "a.ts"), mk("2", "1"));
    expect(await hashAnchor(root, "a.ts", "charge")).toBe(base);
    await writeFile(join(root, "a.ts"), mk("1", "2"));
    expect(await hashAnchor(root, "a.ts", "charge")).not.toBe(base);
  });
});

describe("hash do trecho e comentários", () => {
  it("só comentários da linguagem saem do trecho (nós comment, não regex)", async () => {
    const h = async (f: string, src: string, sym: string) => hashAnchor(await repo({ [f]: src }), f, sym);

    // Python: `//` é divisão inteira
    expect(await h("a.py", "def f(a, b):\n    return a // b\n", "f")).not.toBe(await h("a.py", "def f(a, b):\n    return a // c\n", "f"));
    // Python: comentário no fim da linha não muda o hash
    expect(await h("a.py", "def f(a):\n    return a  # um\n", "f")).toBe(await h("a.py", "def f(a):\n    return a  # outro\n", "f"));
    // TS/JS: campo privado em linha própria conta
    const cls = (v: number) => `class A {\n  #n = ${v}\n  m() {}\n}\n`;
    expect(await h("a.ts", cls(1), "A")).not.toBe(await h("a.ts", cls(2), "A"));
    expect(await h("a.ts", cls(1), "A")).not.toBe(await h("a.ts", "class A {\n  m() {}\n}\n", "A"));
    // TS: comentários continuam fora
    expect(await h("a.ts", "function f() {\n  return 1; // x\n}\n", "f")).toBe(await h("a.ts", "function f() {\n  /* y */ return 1;\n}\n", "f"));
  });

  it("Python: a indentação conta (mover return para fora do if muda o hash); espaço interno e comentário não", async () => {
    const h = async (src: string) => hashAnchor(await repo({ "a.py": src }), "a.py", "f");
    const dentro = "def f(a):\n    if a:\n        a = 1\n        return a\n    return 0\n";
    const fora = "def f(a):\n    if a:\n        a = 1\n    return a\n    return 0\n";
    expect(await h(dentro)).not.toBe(await h(fora));
    const solto = "def f(a):\n    if a:\n        a   =   1  # um\n        # só comentário\n        return  a   \n    return 0\n";
    expect(await h(solto)).toBe(await h(dentro));
    // método: a indentação do corpo conta também dentro de uma classe
    const m = async (src: string) => hashAnchor(await repo({ "b.py": src }), "b.py", "C.m");
    expect(await m("class C:\n    def m(self, a):\n        if a:\n            return 1\n        return 2\n")).not.toBe(
      await m("class C:\n    def m(self, a):\n        if a:\n            pass\n            return 1\n        return 2\n"),
    );
    // TS segue sem depender de indentação
    const t = async (src: string) => hashAnchor(await repo({ "a.ts": src }), "a.ts", "f");
    expect(await t("function f(a) {\n  if (a) {\n    return 1;\n  }\n}\n")).toBe(await t("function f(a) { if (a) { return 1; } }\n"));
  });

  it("hash sem símbolo segue idêntico ao hashText do arquivo", async () => {
    const src = "def f(a):\n    return a // 2  # c\n";
    expect(await hashAnchor(await repo({ "a.py": src }), "a.py")).toBe(hashText(src));
  });
});
