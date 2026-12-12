import type { Check } from "@dubito/core";
import { OUTSIDE, clip, readSource } from "../confine.js";
import { ParseTimeoutError, UnsupportedFormError, describeError, findSymbol, langOf, normalizeSignature, type Decl } from "../symbols.js";
import type { CheckResult, Ctx, Verifier } from "../types.js";

type Lookup = { decls: Decl[] } | { result: CheckResult };

/** Resolve `arquivo#nome`; arquivo ausente conta como símbolo ausente. */
async function lookup(kind: string, check: Check, root: string): Promise<Lookup> {
  const i = check.target.indexOf("#");
  const path = i < 0 ? "" : check.target.slice(0, i);
  const name = i < 0 ? "" : check.target.slice(i + 1);
  const parts = name.split(".");
  if (!path || !name || parts.length > 2 || parts.some((x) => !x)) return { result: { outcome: "unknown", reason: `${kind}: target inválido "${check.target}" (use arquivo#nome)` } };
  if (!langOf(path)) return { result: { outcome: "unknown", reason: `${kind}: linguagem não suportada (${path})` } };
  const file = await readSource(root, path);
  if (file.status === "outside") return { result: { outcome: "unknown", reason: `${kind}: ${OUTSIDE} (${path})` } };
  if (file.status === "too-large") return { result: { outcome: "unknown", reason: `${kind}: arquivo grande demais para o parse (${path})` } };
  if (file.status !== "ok") return { decls: [] }; // arquivo ausente conta como símbolo ausente
  const src = file.src;
  try {
    return { decls: await findSymbol(src, path, name) };
  } catch (e) {
    if (e instanceof UnsupportedFormError) return { result: { outcome: "unknown", reason: `${kind}: ${e.message} (${path})` } };
    if (e instanceof ParseTimeoutError) return { result: { outcome: "unknown", reason: `${kind}: tempo de parse excedido (${path})` } };
    return { result: { outcome: "unknown", reason: `${kind}: falha ao ler ${path}: ${describeError(e)}` } };
  }
}

/** expect: true (padrão) ou false; aceita também "false" vindo da CLI. */
export const symbolExists: Verifier = async (check, { root }: Ctx) => {
  const r = await lookup("symbol-exists", check, root);
  if ("result" in r) return r.result;
  const want = !(check.expect === false || check.expect === "false");
  const found = r.decls.length > 0;
  if (found === want) return { outcome: "pass" };
  return { outcome: "fail", reason: `${check.target} ${want ? "não existe mais" : "passou a existir"}` };
};

/** expect: "(params) => Ret" (TS/JS) ou "(params) -> Ret" (Python), comparado sem espaços. */
export const symbolSignature: Verifier = async (check, { root }: Ctx) => {
  if (typeof check.expect !== "string" || !check.expect.trim()) {
    return { outcome: "unknown", reason: "symbol-signature: sem expect com a assinatura esperada" };
  }
  const r = await lookup("symbol-signature", check, root);
  if ("result" in r) return r.result;
  if (r.decls.length === 0) return { outcome: "fail", reason: `${check.target} não existe mais` };
  const sigs = r.decls.map((d) => d.signature).filter((s): s is string => s !== null);
  if (sigs.length === 0) return { outcome: "unknown", reason: `symbol-signature: ${check.target} não é chamável` };
  const want = normalizeSignature(check.expect);
  if (sigs.some((s) => normalizeSignature(s) === want)) return { outcome: "pass" };
  return { outcome: "fail", reason: `${check.target}: assinatura ${clip(sigs.join(" | "))}, esperada ${check.expect}` };
};
