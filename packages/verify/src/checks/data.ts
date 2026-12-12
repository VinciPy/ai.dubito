import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { OUTSIDE, globInside } from "../confine.js";
import { DataExpect, type Check, type Hysteresis } from "@dubito/core";
import type { CheckResult, Verifier } from "../types.js";
import { JUNIT_COLUMNS, parseJUnit } from "./junit.js";

const READERS: Record<string, string> = {
  ".csv": "read_csv_auto",
  ".tsv": "read_csv_auto",
  ".json": "read_json_auto",
  ".jsonl": "read_json_auto",
  ".ndjson": "read_json_auto",
  ".parquet": "read_parquet",
  ".xml": "junit",
};

/** Arquivos de `source` de um check data, relativos à raiz e ordenados. */
export async function sourceFiles(target: string, root: string): Promise<string[] | null> {
  return globInside(root, target);
}

/** JUnit XML → JSONL temporário com colunas fixas, lido por read_json. */
async function junitSource(root: string, files: string[], tmp: string): Promise<string> {
  const rows = [];
  for (const f of files) rows.push(...parseJUnit(await readFile(join(root, f), "utf8"), f));
  if (rows.length === 0) throw new Error("JUnit XML sem <testcase>");
  const out = join(tmp, "junit.jsonl");
  await writeFile(out, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const cols = Object.entries(JUNIT_COLUMNS).map(([k, t]) => `${k}: ${sqlStr(t)}`).join(", ");
  return `read_json(${sqlStr(out)}, format = 'newline_delimited', columns = {${cols}})`;
}

const sqlStr = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Glob simples (`*`, `**`, `?`) contra um caminho relativo; sem curingas, igualdade. */
export function matchesGlob(glob: string, path: string): boolean {
  if (!/[*?[{]/.test(glob)) return glob === path;
  const re = glob
    .replace(/[.+^$()|\\]/g, "\\$&")
    .replace(/\*\*\/?/g, "\u0000")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, "[^/]")
    .replace(/\u0000/g, ".*");
  return new RegExp(`^${re}$`).test(path);
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(4)));
}

function describe(e: DataExpect): string {
  const parts: string[] = [];
  if (e.gt !== undefined) parts.push(`> ${fmt(e.gt)}`);
  if (e.gte !== undefined) parts.push(`>= ${fmt(e.gte)}`);
  if (e.lt !== undefined) parts.push(`< ${fmt(e.lt)}`);
  if (e.lte !== undefined) parts.push(`<= ${fmt(e.lte)}`);
  if (e.eq !== undefined) parts.push(`= ${fmt(e.eq)}`);
  if (e.between) parts.push(`entre ${fmt(e.between[0])} e ${fmt(e.between[1])}`);
  return parts.join(" e ");
}

export function satisfies(v: number, e: DataExpect): boolean {
  if (e.gt !== undefined && !(v > e.gt)) return false;
  if (e.gte !== undefined && !(v >= e.gte)) return false;
  if (e.lt !== undefined && !(v < e.lt)) return false;
  if (e.lte !== undefined && !(v <= e.lte)) return false;
  if (e.eq !== undefined && v !== e.eq) return false;
  if (e.between && !(v >= e.between[0] && v <= e.between[1])) return false;
  return true;
}

/**
 * Avalia v contra expect e, se houver, contra a histerese. O verificador não tem
 * estado: dentro da faixa morta devolve `unknown`, e a cascata mantém o status atual.
 */
export function judge(v: number, n: number, check: Pick<Check, "expect" | "min_n" | "hysteresis">): CheckResult {
  const e = DataExpect.parse(check.expect);
  const shown = `v=${fmt(v)} (n=${n}), esperado ${describe(e)}`;
  if (check.min_n !== undefined && n < check.min_n)
    return { outcome: "unknown", reason: `amostra insuficiente: n=${n} < min_n=${check.min_n}` };
  const ok = satisfies(v, e);
  const h: Hysteresis | undefined = check.hysteresis;
  if (h) {
    if (ok) {
      const clear = (h.pass_above === undefined || v > h.pass_above) && (h.pass_below === undefined || v < h.pass_below);
      if (!clear) return { outcome: "unknown", reason: `zona de histerese: ${shown}` };
    } else {
      const clear = (h.fail_below === undefined || v < h.fail_below) && (h.fail_above === undefined || v > h.fail_above);
      if (!clear) return { outcome: "unknown", reason: `zona de histerese: ${shown}` };
    }
  }
  return ok ? { outcome: "pass" } : { outcome: "fail", reason: shown };
}

type DuckModule = typeof import("@duckdb/node-api");
let duck: Promise<DuckModule> | undefined;

/**
 * target = arquivo ou glob versionado (CSV, TSV, JSON, JSONL, Parquet ou JUnit XML),
 * exposto como a tabela `source`. JUnit vira uma linha por testcase com as colunas de
 * `JUNIT_COLUMNS` (run, suite, classname, name, file, time, failed, error, skipped, status). query devolve uma linha com `v` (valor) e `n` (tamanho da amostra).
 */
export const data: Verifier = async (check, { root }) => {
  if (!check.query) return { outcome: "unknown", reason: "data: query ausente" };
  const files = await sourceFiles(check.target, root);
  if (!files) return { outcome: "unknown", reason: `data: ${OUTSIDE} (${check.target})` };
  if (files.length === 0) return { outcome: "unknown", reason: `data: ${check.target} não encontrado` };
  const exts = new Set(files.map((f) => extname(f).toLowerCase()));
  const reader = exts.size === 1 ? READERS[[...exts][0]!] : undefined;
  if (!reader) return { outcome: "unknown", reason: `data: formato não suportado (${[...exts].join(", ")})` };

  let row: Record<string, unknown> | undefined;
  let tmp: string | undefined;
  try {
    let from: string;
    if (reader === "junit") from = await junitSource(root, files, (tmp = await mkdtemp(join(tmpdir(), "aimem-junit-"))));
    else from = `${reader}([${files.map((f) => sqlStr(join(root, f))).join(", ")}])`;
    const { DuckDBInstance } = await (duck ??= import("@duckdb/node-api"));
    const db = await DuckDBInstance.create(":memory:");
    const conn = await db.connect();
    try {
      await conn.run(`create view source as select * from ${from}`);
      row = (await conn.runAndReadAll(check.query)).getRowObjectsJS()[0] as Record<string, unknown> | undefined;
    } finally {
      conn.closeSync();
      db.closeSync();
    }
  } catch (err) {
    return { outcome: "unknown", reason: `data: consulta inválida: ${(err as Error).message.split("\n")[0]}` };
  } finally {
    if (tmp) await rm(tmp, { recursive: true, force: true });
  }
  if (!row || !("v" in row) || !("n" in row))
    return { outcome: "unknown", reason: "data: a consulta deve devolver uma linha com colunas v e n" };
  const n = Number(row.n);
  if (row.v === null || n === 0) return { outcome: "unknown", reason: `amostra vazia (n=${n})` };
  const v = Number(row.v);
  if (!Number.isFinite(v) || !Number.isFinite(n)) return { outcome: "unknown", reason: "data: v ou n não numérico" };
  return judge(v, n, check);
};
