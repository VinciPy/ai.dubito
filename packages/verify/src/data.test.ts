import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Check, parseMemory, type Memory } from "@ai-memory/core";
import { refreshDataHashes, selectMemories, verifyMemory } from "./cascade.js";
import { data, judge, matchesGlob } from "./checks/data.js";
import { parseJUnit } from "./checks/junit.js";
import { hashSource } from "./hash.js";

const fixtures = resolve(__dirname, "../../../fixtures/data-check");

async function fixtureMemory(): Promise<Memory> {
  return parseMemory(await readFile(join(fixtures, "flaky-checkout.md"), "utf8"), "flaky-checkout.md");
}

const chk = (extra: Record<string, unknown>) =>
  Check.parse({ kind: "data", target: "r.csv", query: "select avg(x) as v, count(*) as n from source", expect: { gt: 0.5 }, ...extra });

describe("check data: fixture teste instável", () => {
  it("instável → memória continua ativa", async () => {
    const r = await verifyMemory(await fixtureMemory(), { root: join(fixtures, "flaky") });
    expect(r.results[0]!.result.outcome).toBe("pass");
    expect(r.next).toBe("active");
  });
  it("estável → stale com motivo concreto", async () => {
    const r = await verifyMemory(await fixtureMemory(), { root: join(fixtures, "stable") });
    expect(r.next).toBe("stale");
    expect(r.results[0]!.result.reason).toBe("v=0.008 (n=250), esperado > 0.05");
  });
  it("mudança no arquivo de dados seleciona a memória", async () => {
    const m = await fixtureMemory();
    expect(selectMemories([m], new Set(["ci/results.csv"]))).toHaveLength(1);
    expect(selectMemories([m], new Set(["src/a.ts"]))).toHaveLength(0);
  });
});

describe("check data: semântica", async () => {
  const root = await mkdtemp(join(tmpdir(), "aimem-data-"));
  await writeFile(join(root, "r.csv"), "x\n1\n1\n0\n");
  await writeFile(join(root, "r.jsonl"), '{"x":1}\n{"x":0}\n{"x":0}\n');

  it("lê CSV e JSONL", async () => {
    expect((await data(chk({}), { root })).outcome).toBe("pass");
    expect((await data(chk({ target: "r.jsonl" }), { root })).outcome).toBe("fail");
  });
  it("n < min_n → unknown", async () => {
    const r = await data(chk({ min_n: 10 }), { root });
    expect(r.outcome).toBe("unknown");
    expect(r.reason).toMatch(/min_n/);
  });
  it("arquivo ausente ou consulta inválida → unknown", async () => {
    expect((await data(chk({ target: "nada.csv" }), { root })).outcome).toBe("unknown");
    expect((await data(chk({ query: "select nope from source" }), { root })).outcome).toBe("unknown");
    expect((await data(chk({ query: "select 1 as v" }), { root })).reason).toMatch(/v e n/);
  });
  it("histerese: faixa morta → unknown", () => {
    const c = chk({ expect: { gt: 0.05 }, hysteresis: { fail_below: 0.03, pass_above: 0.07 } });
    expect(judge(0.1, 100, c).outcome).toBe("pass");
    expect(judge(0.06, 100, c).outcome).toBe("unknown");
    expect(judge(0.04, 100, c).outcome).toBe("unknown");
    expect(judge(0.01, 100, c).outcome).toBe("fail");
  });
  it("between e eq", () => {
    expect(judge(5, 1, chk({ expect: { between: [1, 10] } })).outcome).toBe("pass");
    expect(judge(11, 1, chk({ expect: { between: [1, 10] } })).outcome).toBe("fail");
    expect(judge(3, 1, chk({ expect: { eq: 3 } })).outcome).toBe("pass");
  });
  it("schema exige query e expect", () => {
    expect(Check.safeParse({ kind: "data", target: "r.csv" }).success).toBe(false);
    expect(Check.safeParse({ kind: "grep", target: "a::b" }).success).toBe(true);
  });
  it("matchesGlob", () => {
    expect(matchesGlob("ci/junit/*.xml", "ci/junit/a.xml")).toBe(true);
    expect(matchesGlob("ci/**/*.csv", "ci/a/b/c.csv")).toBe(true);
    expect(matchesGlob("ci/*.csv", "ci/a/c.csv")).toBe(false);
  });
});

describe("check data: JUnit XML", () => {
  const root = join(fixtures, "junit");
  const q = (sql: string) => Check.parse({ kind: "data", target: "ci/*.xml", query: sql, expect: { gt: 0.05 } });

  it("parseJUnit: uma linha por testcase, ignora CDATA e comentários", () => {
    const rows = parseJUnit(
      '<testsuite name="s"><!-- <testcase name="x"/> --><testcase classname="c" name="a &amp; b" time="0.5"><failure><![CDATA[<testcase/>]]></failure></testcase><testcase name="k"><skipped/></testcase></testsuite>',
      "r.xml",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ run: "r.xml", suite: "s", classname: "c", name: "a & b", time: 0.5, failed: 1, status: "failed" });
    expect(rows[1]).toMatchObject({ skipped: 1, status: "skipped", time: null });
  });
  it("vários relatórios viram a tabela source", async () => {
    const r = await data(q("select avg(failed) as v, count(*) as n from source where name = 'test_checkout'"), { root });
    expect(r.outcome).toBe("pass"); // 1 falha em 2 execuções
    const runs = await data(
      Check.parse({ kind: "data", target: "ci/*.xml", query: "select count(distinct run) as v, count(*) as n from source", expect: { eq: 2 } }),
      { root },
    );
    expect(runs.outcome).toBe("pass");
    const errs = await data(q("select sum(error) as v, count(*) as n from source where name = 'test_cart'"), { root });
    expect(errs.outcome).toBe("pass");
  });
});

describe("check data: hash da fonte", () => {
  it("dado mudado sem check decisivo → suspect", async () => {
    const root = await mkdtemp(join(tmpdir(), "aimem-hash-"));
    await writeFile(join(root, "r.csv"), "x\n1\n");
    const h = await hashSource(root, "r.csv");
    expect(h).toMatch(/^sha256:/);
    expect(await hashSource(root, "nada.csv")).toBeNull();
    const m = await fixtureMemory();
    // min_n alto → check unknown; só o hash decide
    m.meta.checks = [Check.parse({ ...chk({ min_n: 99 }), hash: h })];
    expect((await verifyMemory(m, { root })).hashChanged).toBe(false);
    await writeFile(join(root, "r.csv"), "x\n0\n");
    const r = await verifyMemory(m, { root });
    expect(r.hashChanged).toBe(true);
    expect(r.next).toBe("suspect");
  });
  it("refreshDataHashes grava o hash novo só quando o check passa", async () => {
    const root = await mkdtemp(join(tmpdir(), "aimem-rehash-"));
    await writeFile(join(root, "r.csv"), "x\n1\n");
    const m = await fixtureMemory();
    m.meta.checks = [Check.parse({ kind: "data", target: "r.csv", query: "select avg(x) as v, count(*) as n from source", expect: { gt: 0.5 }, hash: "sha256:00" })];
    const r = await verifyMemory(m, { root });
    expect(r.next).toBe("active");
    expect(await refreshDataHashes(r, { root })).toBe(true);
    expect(m.meta.checks[0]!.hash).toBe(await hashSource(root, "r.csv"));
    await writeFile(join(root, "r.csv"), "x\n0\n");
    const r2 = await verifyMemory(m, { root });
    expect(r2.next).toBe("stale");
    expect(await refreshDataHashes(r2, { root })).toBe(false);
  });
});
