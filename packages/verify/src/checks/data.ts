import { extname, join } from "node:path";
import fg from "fast-glob";
import { DataExpect, type Check, type Hysteresis } from "@ai-memory/core";
import type { CheckResult, Verifier } from "../types.js";

const READERS: Record<string, string> = {
  ".csv": "read_csv_auto",
  ".tsv": "read_csv_auto",
  ".json": "read_json_auto",
  ".jsonl": "read_json_auto",
  ".ndjson": "read_json_auto",
  ".parquet": "read_parquet",
};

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
 * target = arquivo ou glob versionado (CSV, TSV, JSON, JSONL, Parquet), exposto como
 * a tabela `source`. query devolve uma linha com `v` (valor) e `n` (tamanho da amostra).
 */
export const data: Verifier = async (check, { root }) => {
  if (!check.query) return { outcome: "unknown", reason: "data: query ausente" };
  const files = (await fg(check.target, { cwd: root, dot: true })).sort();
  if (files.length === 0) return { outcome: "unknown", reason: `data: ${check.target} não encontrado` };
  const exts = new Set(files.map((f) => extname(f).toLowerCase()));
  const reader = exts.size === 1 ? READERS[[...exts][0]!] : undefined;
  if (!reader) return { outcome: "unknown", reason: `data: formato não suportado (${[...exts].join(", ")})` };

  const list = `[${files.map((f) => sqlStr(join(root, f))).join(", ")}]`;
  let row: Record<string, unknown> | undefined;
  try {
    const { DuckDBInstance } = await (duck ??= import("@duckdb/node-api"));
    const db = await DuckDBInstance.create(":memory:");
    const conn = await db.connect();
    try {
      await conn.run(`create view source as select * from ${reader}(${list})`);
      row = (await conn.runAndReadAll(check.query)).getRowObjectsJS()[0] as Record<string, unknown> | undefined;
    } finally {
      conn.closeSync();
      db.closeSync();
    }
  } catch (err) {
    return { outcome: "unknown", reason: `data: consulta inválida: ${(err as Error).message.split("\n")[0]}` };
  }
  if (!row || !("v" in row) || !("n" in row))
    return { outcome: "unknown", reason: "data: a consulta deve devolver uma linha com colunas v e n" };
  const n = Number(row.n);
  if (row.v === null || n === 0) return { outcome: "unknown", reason: `amostra vazia (n=${n})` };
  const v = Number(row.v);
  if (!Number.isFinite(v) || !Number.isFinite(n)) return { outcome: "unknown", reason: "data: v ou n não numérico" };
  return judge(v, n, check);
};
