import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { MAX_FILE_BYTES, OUTSIDE, globInside } from "../confine.js";
import type { CheckResult, Verifier } from "../types.js";

/** Tamanho máximo do padrão (mitigação de ReDoS). */
export const MAX_PATTERN_LENGTH = 200;

/**
 * Heurística (mitigação, não prova): barra o grupo repetido por `+`, `*` ou `{n,}` cujo conteúdo
 * termina em quantificador ilimitado sem um separador obrigatório depois dele: `(a+)+`, `(a*)*`,
 * `(a|b+){2,}`, `(\w+\s?)+$` (o `\s?` é opcional, então não separa). Um literal obrigatório no fim
 * do grupo, como o `\.` de `(\d+\.)+\d+`, torna o padrão aceito. Não pega alternância sobreposta
 * como `(a|a)*` nem separador que sobrepõe o quantificador como `(.*a)*`; por isso o limite de
 * tamanho do padrão e do arquivo também valem. Escapes e classes de caracteres são ignorados antes.
 */
export function hasNestedQuantifier(pattern: string): boolean {
  const flat = pattern.replace(/\\./g, "x").replace(/\[(?:\\.|[^\]\\])*\]/g, "x");
  let i = 0;
  let bad = false;
  /** Quantificador em `i`: ilimitado, opcional (mínimo 0) ou obrigatório; avança também o `?`/`+` de lazy/possessivo. */
  const quant = (): "unbounded" | "optional" | "once" => {
    const c = flat[i];
    let q: "unbounded" | "optional" | "once" | null = null;
    if (c === "+" || c === "*") q = "unbounded";
    else if (c === "?") q = "optional";
    else if (c === "{") {
      const m = /^\{(\d+)(,(\d*))?\}/.exec(flat.slice(i));
      if (m) {
        i += m[0].length - 1;
        q = m[2] !== undefined && m[3] === "" ? "unbounded" : m[1] === "0" ? "optional" : "once";
      }
    }
    if (!q) return "once";
    i++;
    if (flat[i] === "?" || flat[i] === "+") i++;
    return q;
  };
  /** Lê uma sequência com alternativas até `)`; devolve se alguma termina em quantificador ilimitado sem separador obrigatório. */
  const seq = (): boolean => {
    let anyRisky = false;
    let risky = false;
    while (i < flat.length && flat[i] !== ")") {
      const c = flat[i]!;
      if (c === "|") {
        anyRisky ||= risky;
        risky = false;
        i++;
        continue;
      }
      if (c === "^" || c === "$") {
        i++;
        continue;
      }
      let inner = false;
      const group = c === "(";
      if (group) {
        i++;
        if (flat[i] === "?") i += /^\?(?:<[=!]|<[^>]*>|[:=!])/.exec(flat.slice(i))?.[0].length ?? 1;
        inner = seq();
        if (flat[i] === ")") i++;
      } else i++;
      const q = quant();
      if (group && q === "unbounded" && inner) bad = true;
      if (q === "unbounded") risky = true;
      else if (q === "optional") risky ||= inner;
      else risky = inner;
    }
    return anyRisky || risky;
  };
  while (i < flat.length) {
    seq();
    if (i < flat.length) i++; // `)` sobrando
  }
  return bad;
}

/** target = "src/billing/**::: number"; expect = "present" | "absent" (padrão present). Troca por ripgrep depois. */
export const grep: Verifier = async (check, { root }) => {
  const [glob, pattern] = check.target.split("::");
  if (!glob || pattern === undefined) return { outcome: "unknown", reason: "target inválido" };
  let re: RegExp;
  try {
    if (pattern.length > MAX_PATTERN_LENGTH || hasNestedQuantifier(pattern)) throw new Error("rejeitado");
    re = new RegExp(pattern);
  } catch {
    return { outcome: "unknown", reason: "grep: padrão inválido ou grande demais" };
  }
  const files = await globInside(root, glob, { onlyFiles: true });
  if (!files) return { outcome: "unknown", reason: `grep: ${OUTSIDE} (${glob})` };
  let found: string | undefined;
  let skipped = 0;
  for (const f of files) {
    const abs = join(root, f);
    if ((await stat(abs)).size > MAX_FILE_BYTES) {
      skipped++;
      continue;
    }
    if (re.test(await readFile(abs, "utf8"))) {
      found = f;
      break;
    }
  }
  const note = skipped ? ` (${skipped} arquivo(s) acima de 2 MiB pulados)` : "";
  const wantAbsent = check.expect === "absent";
  let r: CheckResult;
  if (wantAbsent) r = found ? { outcome: "fail", reason: `/${pattern}/ apareceu em ${found}` } : { outcome: "pass" };
  else r = found ? { outcome: "pass" } : { outcome: "fail", reason: `/${pattern}/ não aparece em ${glob}` };
  return note ? { ...r, reason: `${r.reason ?? "ok"}${note}` } : r;
};
