import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { MAX_FILE_BYTES, OUTSIDE, globInside } from "../confine.js";
import type { CheckResult, Verifier } from "../types.js";

/** Tamanho máximo do padrão (mitigação de ReDoS). */
export const MAX_PATTERN_LENGTH = 200;

/**
 * Heurística (mitigação, não prova): quantificador aninhado óbvio, isto é, um grupo que contém
 * `+`, `*` ou `{n,}` e que é ele mesmo repetido por `+`, `*` ou `{n,}`: `(a+)+`, `(a*)*`, `(a+)*`,
 * `(a|b+){2,}`. Escapes e classes de caracteres são ignorados antes. Não pega alternância
 * sobreposta como `(a|a)*`; por isso o limite de tamanho do padrão e do arquivo também valem.
 */
export function hasNestedQuantifier(pattern: string): boolean {
  const flat = pattern.replace(/\\./g, "x").replace(/\[(?:\\.|[^\]\\])*\]/g, "x");
  const open = /[+*]|\{\d+,\d*\}/;
  const stack: boolean[] = []; // por grupo aberto: já viu quantificador dentro?
  for (let i = 0; i < flat.length; i++) {
    const c = flat[i]!;
    if (c === "(") stack.push(false);
    else if (c === ")") {
      const inner = stack.pop() ?? false;
      if (inner && open.test(flat.slice(i + 1).match(/^(?:[+*]|\{\d+,\d*\})/)?.[0] ?? "")) return true;
      if (inner && stack.length) stack[stack.length - 1] = true;
    } else if (stack.length && (c === "+" || c === "*" || (c === "{" && /^\{\d+,\d*\}/.test(flat.slice(i))))) {
      stack[stack.length - 1] = true;
    }
  }
  return false;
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
