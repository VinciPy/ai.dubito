import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Language } from "web-tree-sitter";
import type { Check } from "@dubito/core";
import { symbolExists, symbolSignature } from "./checks/symbol.js";
import { hashAnchorDetailed } from "./hash.js";
import { findSymbol, setLanguageLoader } from "./symbols.js";

async function repo(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "aimem-sym-"));
  for (const [f, src] of Object.entries(files)) await writeFile(join(root, f), src);
  return root;
}
const exists = (root: string, target: string, expect?: unknown) =>
  symbolExists({ kind: "symbol-exists", target, ...(expect === undefined ? {} : { expect }) } as Check, { root });
const signature = (root: string, target: string, expect?: string) =>
  symbolSignature({ kind: "symbol-signature", target, ...(expect === undefined ? {} : { expect }) } as Check, { root });

describe("symbol-exists", () => {
  it("pass para cada forma top-level em TS, JS e Python", async () => {
    const root = await repo({
      "a.ts": [
        "function fn(a: number) { return a }",
        "class Klass {}",
        "const arrow = (x: number) => x;",
        "interface Iface { a: string }",
        "type Alias = { a: string };",
        "enum Color { Red }",
      ].join("\n"),
      "d.ts": "export default function dflt() {}\n",
      "b.js": "function jsFn() {}\nconst jsExpr = function () {};\n",
      "c.py": "def py_fn(a):\n    return a\n\nclass PyKlass:\n    pass\n",
    });
    const targets = [
      "a.ts#fn", "a.ts#Klass", "a.ts#arrow", "a.ts#Iface", "a.ts#Alias", "a.ts#Color",
      "d.ts#dflt", "b.js#jsFn", "b.js#jsExpr", "c.py#py_fn", "c.py#PyKlass",
    ];
    for (const t of targets) expect((await exists(root, t)).outcome, t).toBe("pass");
  });

  it("fail para nome em comentário, string ou variável local", async () => {
    const root = await repo({
      "a.ts": "// charge aqui\nconst s = 'charge';\nfunction outer() { const local = () => 1; return local }\n",
      "a.py": "# charge\ns = 'charge'\ndef outer():\n    def local():\n        pass\n",
    });
    for (const t of ["a.ts#charge", "a.ts#local", "a.py#charge", "a.py#local"]) {
      expect((await exists(root, t)).outcome, t).toBe("fail");
    }
  });

  it("Classe.metodo em TS e Python", async () => {
    const root = await repo({
      "a.ts": "class A {\n  m(x: number) { return x }\n}\nfunction m() {}\n",
      "a.py": "class A:\n    def m(self):\n        pass\n\ndef n():\n    pass\n",
    });
    expect((await exists(root, "a.ts#A.m")).outcome).toBe("pass");
    expect((await exists(root, "a.py#A.m")).outcome).toBe("pass");
    expect((await exists(root, "a.py#A.n")).outcome).toBe("fail");
    expect((await exists(root, "a.ts#B.m")).outcome).toBe("fail");
    const fora = await repo({ "a.ts": "class A {\n  other() {}\n}\nfunction m() {}\n" });
    expect((await exists(fora, "a.ts#A.m")).outcome).toBe("fail"); // m existe, mas fora de A
    const campo = await repo({ "a.ts": "class A {\n  m = (x: number): void => {};\n  n = 1;\n}\n" });
    expect((await exists(campo, "a.ts#A.m")).outcome).toBe("pass");
    expect((await exists(campo, "a.ts#A.n")).outcome).toBe("fail"); // campo sem função não é método
    expect((await signature(campo, "a.ts#A.m", "(x: number) => void")).outcome).toBe("pass");
  });

  it("fail com target no motivo para símbolo ou arquivo ausente", async () => {
    const root = await repo({ "a.ts": "function f() {}\n" });
    for (const e of [undefined, true]) {
      for (const t of ["a.ts#nada", "sumiu.ts#f"]) {
        const r = await exists(root, t, e);
        expect(r.outcome, t).toBe("fail");
        expect(r.reason).toContain(t);
      }
    }
  });

  it("expect false inverte o resultado", async () => {
    const root = await repo({ "a.ts": "function f() {}\n" });
    expect((await exists(root, "a.ts#nada", false)).outcome).toBe("pass");
    expect((await exists(root, "a.ts#f", false)).outcome).toBe("fail");
  });

  it("as 9 extensões decidem e as outras dão unknown", async () => {
    const ts = "function f(a) { return a }\n";
    const exts = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
    const files: Record<string, string> = { "x.py": "def f(a):\n    return a\n", "x.go": "func f() {}\n", "x.rb": "def f; end\n" };
    for (const e of exts) files[`x${e}`] = ts;
    const root = await repo(files);
    for (const e of [...exts, ".py"]) {
      expect((await exists(root, `x${e}#f`)).outcome, e).toBe("pass");
      expect((await exists(root, `x${e}#g`)).outcome, e).toBe("fail");
    }
    for (const e of [".go", ".rb"]) {
      const r = await exists(root, `x${e}#f`);
      expect(r.outcome).toBe("unknown");
      expect(r.reason).toMatch(/linguagem não suportada/);
    }
  });

  it("target sem # ou nome vazio é inválido", async () => {
    const root = await repo({ "a.ts": "class A { static s() {} }\nfunction f() {}\n" });
    for (const t of ["a.ts", "a.ts#", "a.ts#.A", "a.ts#A.", "a.ts#A.s.zzz"]) {
      const r = await exists(root, t);
      expect(r.outcome, t).toBe("unknown");
      expect(r.reason).toMatch(/target inválido/);
    }
  });

  it("arquivo com erro de sintaxe decide sem lançar", async () => {
    const root = await repo({
      "a.ts": "function ok(a: number) { return a }\nfunction broken( {{{ \n",
      "a.py": "def ok(a):\n    return a\n\ndef broken(:\n",
    });
    expect((await exists(root, "a.ts#ok")).outcome).toBe("pass");
    expect((await exists(root, "a.ts#nada")).outcome).toBe("fail");
    expect((await exists(root, "a.py#ok")).outcome).toBe("pass");
    expect((await exists(root, "a.py#nada")).outcome).toBe("fail");
  });
});

describe("symbol-signature", () => {
  it("TS normaliza espaços e async e detecta tipo trocado", async () => {
    const root = await repo({
      "a.ts": "export async function charge(amount: Money, customer: CustomerId): Promise<Receipt> { return x }\n",
      "b.ts": "export async function charge(amount: number, customer: CustomerId): Promise<Receipt> { return x }\n",
    });
    expect((await signature(root, "a.ts#charge", "(amount: Money, customer: CustomerId) => Promise<Receipt>")).outcome).toBe("pass");
    expect((await signature(root, "a.ts#charge", "(amount:Money,customer:CustomerId)=>Promise<Receipt>")).outcome).toBe("pass");
    expect((await signature(root, "b.ts#charge", "(amount: Money, customer: CustomerId) => Promise<Receipt>")).outcome).toBe("fail");
  });

  it("const arrow, método e vírgula final", async () => {
    const root = await repo({
      "a.ts": [
        "export const pay = async (amount: Money): Promise<Receipt> => x;",
        "class Svc {\n  run(id: string): void {}\n}",
        "function trail(\n  a: number,\n  b: string,\n): boolean { return true }",
        "const one = x => x;",
      ].join("\n"),
    });
    expect((await signature(root, "a.ts#pay", "(amount: Money) => Promise<Receipt>")).outcome).toBe("pass");
    expect((await signature(root, "a.ts#Svc.run", "(id: string) => void")).outcome).toBe("pass");
    expect((await signature(root, "a.ts#trail", "(a: number, b: string) => boolean")).outcome).toBe("pass");
    expect((await signature(root, "a.ts#one", "(x)")).outcome).toBe("pass");
    expect((await signature(root, "a.ts#pay", "(amount: Money) => Receipt")).outcome).toBe("fail");
  });

  it("Python com self, default e sem retorno", async () => {
    const root = await repo({
      "a.py": "class Billing:\n    def charge(self, amount: Money) -> Receipt:\n        pass\n\ndef f(a, b=1):\n    pass\n",
    });
    expect((await signature(root, "a.py#Billing.charge", "(self, amount: Money) -> Receipt")).outcome).toBe("pass");
    expect((await signature(root, "a.py#f", "(a, b=1)")).outcome).toBe("pass");
    expect((await signature(root, "a.py#f", "(a, b=1) -> None")).outcome).toBe("fail");
  });

  it("fail cita assinatura encontrada e esperada", async () => {
    const root = await repo({ "a.ts": "function f(a: number): string { return '' }\n" });
    const r = await signature(root, "a.ts#f", "(a: string) => string");
    expect(r.outcome).toBe("fail");
    expect(r.reason).toContain("(a: number) => string");
    expect(r.reason).toContain("(a: string) => string");
  });

  it("overload passa se alguma declaração bater", async () => {
    const root = await repo({
      "a.ts": "function f(a: string): string;\nfunction f(a: number): number;\nfunction f(a: any): any { return a }\n",
    });
    expect((await signature(root, "a.ts#f", "(a: number) => number")).outcome).toBe("pass");
    expect((await signature(root, "a.ts#f", "(a: boolean) => boolean")).outcome).toBe("fail");
  });

  it("ausente falha e não chamável ou sem expect dá unknown", async () => {
    const root = await repo({
      "a.ts": "function f(a: number) {}\nclass K {}\ninterface I { a: 1 }\ntype T = string;\nconst X = 1;\n",
      "a.go": "func f() {}\n",
    });
    expect((await signature(root, "a.ts#nada", "()")).outcome).toBe("fail");
    expect((await signature(root, "sumiu.ts#f", "()")).outcome).toBe("fail");
    for (const [t, e] of [["a.ts#f", undefined], ["a.ts#K", "()"], ["a.ts#I", "()"], ["a.ts#T", "()"], ["a.ts#X", "()"], ["a.go#f", "()"]] as const) {
      const r = await signature(root, t, e);
      expect(r.outcome, t).toBe("unknown");
      expect(r.reason, t).toBeTruthy();
    }
  });
});

describe("parser", () => {
  afterEach(() => setLanguageLoader(null));

  it("carrega as 4 gramáticas e aguenta chamadas simultâneas a frio", async () => {
    setLanguageLoader(null); // cache vazio: começa a frio
    const cases: Array<[string, string]> = [
      ["a.ts", "function f(a: number) {}"],
      ["a.tsx", "function f(a: number) { return <div/> }"],
      ["a.js", "function f(a) {}"],
      ["a.py", "def f(a):\n    pass\n"],
    ];
    const runs = await Promise.all(
      Array.from({ length: 10 }, (_, i) => findSymbol(cases[i % 4]![1], cases[i % 4]![0], "f")),
    );
    for (const [i, decls] of runs.entries()) {
      expect(decls.length, cases[i % 4]![0]).toBe(1);
      expect(decls).toEqual(runs[i % 4]);
    }
  });

  it("falha ao carregar gramática dá unknown e hash null sem lançar", async () => {
    const { hashAnchor, hashText } = await import("./hash.js");
    setLanguageLoader(async () => {
      throw new Error("wasm quebrado");
    });
    const src = "function f(a: number) {}\nfunction g() {}\n";
    const root = await repo({ "a.ts": src });
    for (const r of [await exists(root, "a.ts#f"), await signature(root, "a.ts#f", "(a: number)")]) {
      expect(r.outcome).toBe("unknown");
      expect(r.reason).toContain("wasm quebrado");
    }
    expect(await hashAnchor(root, "a.ts", "f")).toBeNull(); // nunca um hash de outra natureza
    expect(await hashAnchor(root, "a.ts")).toBe(hashText(src)); // sem símbolo segue o arquivo inteiro
  });
});

describe("carregador de gramáticas", () => {
  afterEach(() => {
    setLanguageLoader(null);
    vi.restoreAllMocks();
  });

  it("falha de Parser.init não fica guardada e a próxima chamada tenta de novo", async () => {
    vi.resetModules();
    const { Parser } = await import("web-tree-sitter");
    const real = Parser.init.bind(Parser);
    const init = vi.spyOn(Parser, "init").mockRejectedValueOnce(new Error("init quebrou")).mockImplementation(real);
    const fresh = await import("./symbols.js");
    await expect(fresh.findSymbol("function f() {}", "a.ts", "f")).rejects.toThrow("init quebrou");
    const decls = await fresh.findSymbol("function f() {}", "a.ts", "f");
    expect(decls).toHaveLength(1);
    expect(init).toHaveBeenCalledTimes(2);
  });

  it("falha tardia de um carregador antigo não apaga o cache do carregador novo", async () => {
    const req = createRequire(import.meta.url);
    let calls = 0;
    const good = async () => {
      calls++;
      return Language.load(req.resolve("tree-sitter-typescript/tree-sitter-typescript.wasm"));
    };
    let fail!: (e: Error) => void;
    setLanguageLoader(() => new Promise((_, rej) => (fail = rej)));
    const old = findSymbol("function f() {}", "a.ts", "f").catch((e: Error) => e);
    setLanguageLoader(good);
    await findSymbol("function f() {}", "a.ts", "f");
    fail(new Error("antigo falhou"));
    expect(await old).toBeInstanceOf(Error);
    await findSymbol("function f() {}", "a.ts", "f");
    expect(calls).toBe(1);
  });
});

describe("declarações ambient, namespace e abstract", () => {
  it("reconhece declare, export declare, namespace e abstract", async () => {
    const root = await repo({
      "a.d.ts": [
        "declare function f(): void;",
        "export declare function g(a: number): string;",
        "declare class K {}",
        "declare interface I {}",
        "declare type T = string;",
        "declare enum E { A }",
        "declare const c: number;",
        "namespace N { export function f(a: number): void {} export class C {} const k = 1; function h() {} }",
        "declare module M { function z(): void }",
        "abstract class A { abstract m(a: number): void }",
      ].join("\n"),
    });
    for (const t of ["f", "g", "K", "I", "T", "E", "c", "N.f", "N.C", "N.k", "N.h", "M.z", "A.m"]) {
      expect((await exists(root, `a.d.ts#${t}`)).outcome, t).toBe("pass");
    }
    expect((await exists(root, "a.d.ts#N.nada")).outcome).toBe("fail");
    expect((await signature(root, "a.d.ts#g", "(a: number) => string")).outcome).toBe("pass");
    expect((await signature(root, "a.d.ts#N.f", "(a: number) => void")).outcome).toBe("pass");
    expect((await signature(root, "a.d.ts#A.m", "(a: number) => void")).outcome).toBe("pass");
  });
});

describe("assinatura com genéricos, accessors, async e normalização", () => {
  it("inclui os parâmetros de tipo como escritos", async () => {
    const root = await repo({
      "a.ts": "function f<T extends X>(a: T): T { return a }\nclass S { m<U>(a: U): U { return a } }\nconst ar = async <T,>(a: T): Promise<T> => a;\nconst fe = function <T>(a: T) { return a };\n",
      "b.tsx": "const g = <T,>(a: T) => a;\n",
      "c.py": "def p[T](a: T) -> T:\n    return a\n",
    });
    expect((await signature(root, "a.ts#f", "<T extends X>(a: T) => T")).outcome).toBe("pass");
    expect((await signature(root, "a.ts#f", "(a: T) => T")).outcome).toBe("fail");
    expect((await signature(root, "a.ts#S.m", "<U>(a: U) => U")).outcome).toBe("pass");
    expect((await signature(root, "a.ts#ar", "<T>(a: T) => Promise<T>")).outcome).toBe("pass");
    expect((await signature(root, "a.ts#fe", "<T>(a: T)")).outcome).toBe("pass");
    expect((await signature(root, "b.tsx#g", "<T>(a: T)")).outcome).toBe("pass");
    expect((await signature(root, "c.py#p", "[T](a: T) -> T")).outcome).toBe("pass");
  });

  it("getter e setter não são chamáveis mas existem", async () => {
    const root = await repo({
      "a.ts": "class A { get g(): number { return 1 } set s(v: number) {} static get sg() { return 1 } m() {} }\n",
      "b.py": "class B:\n    @property\n    def p(self) -> int:\n        return 1\n",
    });
    for (const t of ["A.g", "A.s", "A.sg"]) {
      expect((await exists(root, `a.ts#${t}`)).outcome, t).toBe("pass");
      expect((await signature(root, `a.ts#${t}`, "()")).outcome, t).toBe("unknown");
    }
    expect((await signature(root, "a.ts#A.m", "()")).outcome).toBe("pass");
    // Python: @property segue sendo método
    expect((await signature(root, "b.py#B.p", "(self) -> int")).outcome).toBe("pass");
  });

  it("encontra def/class em if, try e with de topo", async () => {
    const root = await repo({
      "a.py": "if TYPE_CHECKING:\n    def f(): pass\nelse:\n    def g(): pass\ntry:\n    class K: pass\nexcept ImportError:\n    def h(): pass\nfinally:\n    def i(): pass\nwith x:\n    def w(): pass\ndef outer():\n    if y:\n        def inner(): pass\n",
      "a.ts": "if (x) { function f() {} } else { function g() {} }\ntry { const k = 1 } catch (e) { function h() {} }\nfunction outer() { if (y) { function inner() {} } }\n",
    });
    for (const t of ["a.py#f", "a.py#g", "a.py#K", "a.py#h", "a.py#i", "a.py#w", "a.ts#f", "a.ts#g", "a.ts#k", "a.ts#h"]) {
      expect((await exists(root, t)).outcome, t).toBe("pass");
    }
    expect((await exists(root, "a.py#inner")).outcome).toBe("fail");
    expect((await exists(root, "a.ts#inner")).outcome).toBe("fail");
    expect((await exists(root, "a.py#nada")).outcome).toBe("fail");
  });

  it("normaliza espaço só entre tokens de palavra e descarta async", async () => {
    const root = await repo({
      "a.ts": "function f(a: readonly string[], b: keyof T): void {}\nasync function af(a: number): Promise<void> {}\nconst aa = async (a: number): Promise<void> => {};\n",
      "a.py": "async def pf(a: int) -> None:\n    pass\n",
    });
    expect((await signature(root, "a.ts#f", "(a:readonly string[],b:keyof T)=>void")).outcome).toBe("pass");
    expect((await signature(root, "a.ts#f", "(a:readonlystring[],b:keyofT)=>void")).outcome).toBe("fail");
    expect((await signature(root, "a.ts#af", "(a: number) => Promise<void>")).outcome).toBe("pass");
    expect((await signature(root, "a.ts#aa", "(a: number) => Promise<void>")).outcome).toBe("pass");
    expect((await signature(root, "a.py#pf", "(a: int) -> None")).outcome).toBe("pass");
  });
});

describe("namespace composto e módulo com nome em string", () => {
  it("dão unknown (não fail) quando o símbolo não é achado, e o hash é null com o motivo; símbolo achado não muda", async () => {
    const root = await repo({
      "n.ts": "namespace A.B { export function h() {} }\ndeclare module \"x\" { function z(): void }\nexport function top(a: number): void {}\n",
      "p.ts": "namespace Simples { export function h() {} }\n",
    });
    const REASON = "forma não suportada: namespace composto ou módulo com nome em string";
    for (const t of ["A", "A.B", "x.z", "A.h", "falta"]) {
      const e = await exists(root, `n.ts#${t}`);
      expect(e.outcome, t).toBe("unknown");
      expect(e.reason).toContain(REASON);
      expect((await signature(root, `n.ts#${t}`, "()")).outcome, t).toBe("unknown");
      const d = await hashAnchorDetailed(root, "n.ts", t);
      expect(d, t).toEqual({ hash: null, reason: REASON });
    }
    expect((await exists(root, "n.ts#top")).outcome).toBe("pass");
    expect((await signature(root, "n.ts#top", "(a: number) => void")).outcome).toBe("pass");
    expect((await hashAnchorDetailed(root, "n.ts", "top")).hash).toMatch(/^sha256:/);
    expect((await exists(root, "p.ts#falta")).outcome).toBe("fail");
    expect((await exists(root, "p.ts#Simples.h")).outcome).toBe("pass");
    expect((await hashAnchorDetailed(root, "p.ts", "falta")).reason).toBeUndefined();
  });
});
