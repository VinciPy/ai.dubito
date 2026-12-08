import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Frontmatter, memoryPath, save, type Memory } from "@ai-memory/core";
import { hashAnchor, hashText } from "@ai-memory/verify";
import { verifyCmd } from "./commands.js";

const mem = (id: string, body = "Use httpClient.get, que faz 3 retries."): Memory => ({
  meta: Frontmatter.parse({
    id,
    type: "gotcha",
    scope: "team",
    created: "2026-11-28",
    status: "suspect",
    anchors: [{ path: "client.ts", hash: hashText("export const retries = 0;") }],
  }),
  body,
  file: "",
});

async function repo(...ids: string[]): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "aimem-cli-"));
  await writeFile(join(root, "client.ts"), "export const retries = 5;\n");
  for (const id of ids) await save(root, mem(id));
  return root;
}

let out: string[];
let err: string[];
beforeEach(() => {
  out = [];
  err = [];
  vi.spyOn(console, "log").mockImplementation((...a) => void out.push(a.join(" ")));
  vi.spyOn(console, "warn").mockImplementation((...a) => void err.push(a.join(" ")));
  vi.spyOn(console, "error").mockImplementation((...a) => void err.push(a.join(" ")));
});
afterEach(() => vi.restoreAllMocks());

const answer = (json: string) => async () => json;
const rewrite = answer('{"verdict":"rewrite","reason":"agora são 5 retries","text":"Use httpClient.get, que faz 5 retries."}');

describe("verify --llm", () => {
  it("imprime veredicto e motivo", async () => {
    const root = await repo("m");
    await verifyCmd(root, { llm: true }, { complete: answer('{"verdict":"false","reason":"o retry foi removido"}') });
    expect(out.join("\n")).toMatch(/llm\s+m\s+false: o retry foi removido/);
  });
  it("sem --fix imprime diff e não grava", async () => {
    const root = await repo("m");
    const file = memoryPath(root, mem("m"));
    const before = await readFile(file, "utf8");
    await verifyCmd(root, { llm: true }, { complete: rewrite });
    const text = out.join("\n");
    expect(text).toContain("--- .memory/team/gotcha/m.md");
    expect(text).toContain("+++ .memory/team/gotcha/m.md");
    expect(text).toContain("-status: suspect");
    expect(text).toContain("+status: active");
    expect(text).toContain("+Use httpClient.get, que faz 5 retries.");
    expect(await readFile(file, "utf8")).toBe(before);
  });
  it("com --fix grava a memória proposta", async () => {
    const root = await repo("m");
    await verifyCmd(root, { llm: true, fix: true }, { complete: rewrite });
    const saved = await readFile(memoryPath(root, mem("m")), "utf8");
    expect(saved).toContain("status: active");
    expect(saved).toContain("by: llm");
    expect(saved).toContain("Use httpClient.get, que faz 5 retries.");
  });
  it("sem LLM configurado sai com 2 antes de verificar", async () => {
    const root = await repo("m");
    const prev = process.env.AI_MEMORY_LLM;
    delete process.env.AI_MEMORY_LLM;
    try {
      expect(await verifyCmd(root, { llm: true })).toBe(2);
    } finally {
      if (prev !== undefined) process.env.AI_MEMORY_LLM = prev;
    }
    expect(err.join("\n")).toContain("AI_MEMORY_LLM");
    expect(out.join("\n")).not.toMatch(/verificadas|suspect/);
  });
  it("erro do LLM numa memória não impede as outras e sai com 0", async () => {
    const root = await repo("a", "b");
    let n = 0;
    const complete = async (_system: string, user: string) => {
      n++;
      if (user.includes("id a)")) throw new Error("timeout");
      return '{"verdict":"still-true","reason":"ok"}';
    };
    const code = await verifyCmd(root, { llm: true }, { complete });
    expect(code).toBe(0);
    expect(n).toBe(2);
    expect(err.join("\n")).toMatch(/timeout/);
    const lines = out.join("\n");
    expect(lines).toMatch(/suspect\s+a/);
    expect(lines).toMatch(/llm\s+b\s+still-true: ok/);
  });
  it("com --fix o índice inclui a memória resgatada com o texto novo", async () => {
    const root = await repo("m");
    await verifyCmd(root, { llm: true, fix: true }, { complete: rewrite });
    const index = JSON.parse(await readFile(join(root, ".memory/.index.json"), "utf8")) as { entries: { id: string; line: string }[] };
    expect(index.entries.find((e) => e.id === "m")?.line).toContain("5 retries");
  });
  it("resposta inválida imprime aviso e segue suspect", async () => {
    const root = await repo("m");
    await verifyCmd(root, { llm: true }, { complete: answer('{"verdict":"rewrite","reason":"x"}') });
    expect(err.join("\n")).toMatch(/llm: m: resposta inválida do LLM; segue suspect/);
    expect(out.join("\n")).not.toMatch(/^llm/m);
  });
  it("veredicto false sai com 1", async () => {
    const root = await repo("m");
    expect(await verifyCmd(root, { llm: true }, { complete: answer('{"verdict":"false","reason":"x"}') })).toBe(1);
  });
});

describe("verify --fix", () => {
  it("grava hash de âncora confirmado e a próxima execução fica limpa", async () => {
    const root = await mkdtemp(join(tmpdir(), "aimem-cli-"));
    await writeFile(join(root, "client.ts"), "export const retries = 5;\n");
    const m = mem("m");
    m.meta.status = "active";
    m.meta.checks = [{ kind: "path-exists", target: "client.ts" }];
    await save(root, m);
    await verifyCmd(root, { fix: true });
    const saved = await readFile(memoryPath(root, m), "utf8");
    expect(saved).toContain(`hash: ${await hashAnchor(root, "client.ts")}`);
    expect(saved).toContain("by: deterministic");
    out.length = 0;
    await verifyCmd(root, { fix: true });
    expect(out.join("\n")).not.toMatch(/\bm\b\s/);
    expect(out.join("\n")).toContain("0 gravadas");
  });
});
