import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Frontmatter, type Memory } from "@ai-memory/core";
import { verifyMemory } from "./cascade.js";
import { hashAnchor, hashSource, hashText } from "./hash.js";
import { unifiedDiff } from "./diff.js";
import { applyVerdict, buildJudgePrompt, judgeSuspects, parseVerdict } from "./llm.js";

const mem = (meta: Record<string, unknown>, body = "Use httpClient.get, que faz 3 retries."): Memory => ({
  meta: Frontmatter.parse({ id: "m", type: "gotcha", scope: "team", created: "2026-11-28", ...meta }),
  body,
  file: "",
});

const git = (root: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd: root, encoding: "utf8" }).trim();

async function repo(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "aimem-llm-"));
  git(root, "init", "-q");
  await writeFile(join(root, "client.ts"), "export const retries = 3;\n");
  await writeFile(join(root, "r.csv"), "x\n1\n");
  git(root, "add", ".");
  git(root, "commit", "-qm", "init");
  return root;
}

/** Complete falso que conta as chamadas e devolve a resposta dada. */
function fake(answer: string | ((user: string) => string)) {
  const calls: string[] = [];
  const complete = async (_system: string, user: string) => {
    calls.push(user);
    return typeof answer === "string" ? answer : answer(user);
  };
  return { calls, complete };
}

const changed = () => [{ path: "client.ts", hash: hashText("export const retries = 0;") }];

describe("seleção", () => {
  it("suspect com âncora path chama 1 vez e active com pass chama 0", async () => {
    const root = await repo();
    const suspect = mem({ id: "s", anchors: changed() });
    const active = mem({ id: "a", checks: [{ kind: "path-exists", target: "client.ts" }] });
    const reports = [await verifyMemory(suspect, { root }), await verifyMemory(active, { root })];
    expect(reports.map((r) => r.next)).toEqual(["suspect", "active"]);
    const f = fake('{"verdict":"still-true","reason":"ok"}');
    const out = await judgeSuspects(reports, f.complete, { root });
    expect(f.calls).toHaveLength(1);
    expect(out.map((j) => j.report.memory.meta.id)).toEqual(["s"]);
  });
  it("suspect antiga sem mudança também é julgada", async () => {
    const root = await repo();
    const h = await hashAnchor(root, "client.ts");
    const old = mem({ status: "suspect", anchors: [{ path: "client.ts", hash: h }] });
    const r = await verifyMemory(old, { root });
    expect(r.hashChanged).toBe(false);
    expect(r.next).toBe("suspect");
    const f = fake('{"verdict":"still-true","reason":"ok"}');
    await judgeSuspects([r], f.complete, { root });
    expect(f.calls).toHaveLength(1);
  });
  it("sem âncora path não chama o LLM", async () => {
    const root = await repo();
    const m = mem({ status: "suspect", anchors: [{ glob: "src/**" }] });
    const r = await verifyMemory(m, { root });
    expect(r.next).toBe("suspect");
    const f = fake('{"verdict":"still-true","reason":"ok"}');
    const out = await judgeSuspects([r], f.complete, { root });
    expect(f.calls).toHaveLength(0);
    expect(out).toHaveLength(0);
    expect(m.meta.status).toBe("suspect");
  });
});

describe("prompt", () => {
  it("corpo, código atual e git diff desde verified.commit", async () => {
    const root = await repo();
    const base = git(root, "rev-parse", "HEAD");
    await writeFile(join(root, "client.ts"), "export const retries = 5;\n");
    git(root, "commit", "-qam", "five");
    const m = mem({ anchors: changed(), verified: { at: "2026-11-30", commit: base, by: "deterministic" } });
    const p = await buildJudgePrompt(m, root);
    expect(p).toContain("Use httpClient.get, que faz 3 retries.");
    expect(p).toContain("export const retries = 5;");
    expect(p).toContain("-export const retries = 3;");
    expect(p).toContain("+export const retries = 5;");
  });
  it("sem verified não há diff", async () => {
    const root = await repo();
    const p = await buildJudgePrompt(mem({ anchors: changed() }), root);
    expect(p).toContain("export const retries = 3;");
    expect(p).not.toContain("-export const retries");
    expect(p).not.toContain("+export const retries");
  });
  it("segredo partido no limite do corte sai redigido", async () => {
    const root = await repo();
    const token = "sk-ant-api03-" + "b".repeat(40);
    await writeFile(join(root, "client.ts"), "x".repeat(7980) + "\n" + token + "\n");
    const p = await buildJudgePrompt(mem({ anchors: changed() }), root);
    expect(p).not.toContain("sk-ant-api03-b");
    expect(p).toContain("[REDACTED]");
  });
  it("arquivo longo é cortado em 8000 caracteres e âncora removida é avisada", async () => {
    const root = await repo();
    await writeFile(join(root, "client.ts"), "y".repeat(9000));
    const p = await buildJudgePrompt(mem({ anchors: [...changed(), { path: "gone.ts" }] }), root);
    expect(p).toContain("y".repeat(8000) + "\n[…]");
    expect(p).not.toContain("y".repeat(8001));
    expect(p).toContain("arquivo gone.ts: não existe mais");
  });
  it("segredo na âncora sai redigido", async () => {
    const root = await repo();
    const token = "sk-ant-api03-" + "a".repeat(40);
    await writeFile(join(root, "client.ts"), `export const key = "${token}";\n`);
    const p = await buildJudgePrompt(mem({ anchors: changed() }), root);
    expect(p).toContain("[REDACTED]");
    expect(p).not.toContain(token);
  });
});

describe("veredictos", () => {
  const dataCheck = { kind: "data", target: "r.csv", query: "select 1 as v, 1 as n", expect: { gt: 0 }, hash: "sha256:00" };

  it("still-true volta a active com hashes e verified atualizados", async () => {
    const root = await repo();
    const m = mem({ status: "suspect", anchors: changed(), checks: [dataCheck] });
    const p = await applyVerdict(m, { verdict: "still-true", reason: "ok" }, root);
    expect(p.meta.status).toBe("active");
    expect((p.meta.anchors[0] as { hash?: string }).hash).toBe(await hashAnchor(root, "client.ts"));
    expect(p.meta.checks[0]!.hash).toBe(await hashSource(root, "r.csv"));
    expect(p.meta.verified).toEqual({ by: "llm", commit: git(root, "rev-parse", "HEAD"), at: new Date().toISOString().slice(0, 10) });
    expect(p.body).toBe(m.body);
    expect(m.meta.status).toBe("suspect"); // não muta a original
  });
  it("false vira stale com o motivo", async () => {
    const root = await repo();
    const r = await verifyMemory(mem({ anchors: changed() }), { root });
    const out = await judgeSuspects([r], fake('{"verdict":"false","reason":"o retry foi removido"}').complete, { root });
    expect(out[0]!.proposed!.meta.status).toBe("stale");
    expect(out[0]!.verdict!.reason).toBe("o retry foi removido");
  });
  it("rewrite troca o corpo e volta a active", async () => {
    const root = await repo();
    const m = mem({ status: "suspect", anchors: changed(), checks: [dataCheck] });
    const p = await applyVerdict(m, { verdict: "rewrite", reason: "5 retries", text: "Use httpClient.get, que faz 5 retries." }, root);
    expect(p.meta.checks[0]!.hash).toBe(await hashSource(root, "r.csv"));
    expect(p.meta.verified?.commit).toBe(git(root, "rev-parse", "HEAD"));
    expect(p.body).toBe("Use httpClient.get, que faz 5 retries.");
    expect(p.meta.status).toBe("active");
    expect((p.meta.anchors[0] as { hash?: string }).hash).toBe(await hashAnchor(root, "client.ts"));
    expect(p.meta.verified?.by).toBe("llm");
  });
  it("respostas inválidas mantêm suspect e cerca markdown é aceita", async () => {
    for (const bad of ["isso não é json", '{"verdict":"talvez","reason":"x"}', '{"verdict":"rewrite","reason":"x"}', '{"verdict":"rewrite","reason":"x","text":"  "}'])
      expect(parseVerdict(bad), bad).toBeNull();
    expect(parseVerdict('```json\n{"verdict":"still-true","reason":"ok"}\n```')).toMatchObject({ verdict: "still-true" });

    const root = await repo();
    const r = await verifyMemory(mem({ anchors: changed() }), { root });
    const out = await judgeSuspects([r], fake('{"verdict":"rewrite","reason":"x"}').complete, { root });
    expect(out[0]!.proposed).toBeUndefined();
    expect(out[0]!.warning).toMatch(/inválida/);
    expect(r.next).toBe("suspect");
  });
});

describe("parse", () => {
  it("JSON válido seguido de texto com chaves é aceito", () => {
    expect(parseVerdict('{"verdict":"still-true","reason":"ok"}\nNota: veja {x}')).toEqual({ verdict: "still-true", reason: "ok" });
    expect(parseVerdict('Veja {isto}: {"verdict":"false","reason":"r"}')).toEqual({ verdict: "false", reason: "r" });
    expect(parseVerdict('{} {"verdict":"still-true","reason":"ok"}')).toEqual({ verdict: "still-true", reason: "ok" });
    expect(parseVerdict('exemplo: {"verdict":"x","reason":"y"} resposta: {"verdict":"false","reason":"r"}')).toEqual({ verdict: "false", reason: "r" });
  });
});

describe("diff", () => {
  it("diff unificado marca linhas removidas, adicionadas e mantidas", () => {
    expect(unifiedDiff("p", "a\nb\nc\n", "a\nB\nc\n")).toBe("--- p\n+++ p\n@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n");
    expect(unifiedDiff("p", "a\n", "a\n")).toBe("");
    expect(unifiedDiff("p", "", "a\n")).toBe("--- p\n+++ p\n@@ -0,0 +1,1 @@\n+a\n");
  });
});
