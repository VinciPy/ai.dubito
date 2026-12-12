import type { Check, Memory } from "@dubito/core";
import { pathExists } from "./checks/pathExists.js";
import { jsonPath } from "./checks/jsonPath.js";
import { grep } from "./checks/grep.js";
import { symbolExists, symbolSignature } from "./checks/symbol.js";
import { command } from "./checks/command.js";
import { data, matchesGlob } from "./checks/data.js";
import { hashAnchor, hashSource } from "./hash.js";
import { headCommit, today } from "./llm.js";
import type { Ctx, Verifier, VerifyReport } from "./types.js";

const verifiers: Record<Check["kind"], Verifier> = {
  "path-exists": pathExists,
  "json-path": jsonPath,
  grep,
  "symbol-exists": symbolExists,
  "symbol-signature": symbolSignature,
  command,
  data,
  // anchor-hash é tratado como etapa de frescor, não como check declarado.
  "anchor-hash": async () => ({ outcome: "unknown" }),
};

export interface CascadeOptions {
  /** Paths tocados pelo diff; undefined = verificar tudo (CI noturno). */
  changed?: Set<string>;
}

export function selectMemories(all: Memory[], changed?: Set<string>): Memory[] {
  if (!changed) return all.filter((m) => m.meta.status !== "superseded");
  return all.filter((m) => {
    if (m.meta.status === "superseded") return false;
    const anchored = m.meta.anchors.some((a) => "path" in a && changed.has(a.path));
    const checked = m.meta.checks.some((c) =>
      c.kind === "data"
        ? [...changed].some((p) => matchesGlob(c.target, p)) // o dado também dispara reverificação
        : changed.has(c.target.split(/#|::/)[0]!),
    );
    return anchored || checked;
  });
}

export async function verifyMemory(m: Memory, ctx: Ctx): Promise<VerifyReport> {
  // 1. Frescor: algum hash ancorado mudou?
  let hashChanged = false;
  for (const a of m.meta.anchors) {
    if (!("path" in a) || !a.hash) continue;
    const now = await hashAnchor(ctx.root, a.path, a.symbol);
    if (now === a.hash) continue;
    // Hash gravado antes do hash por símbolo: se ainda bate com o arquivo inteiro, nada mudou
    // (só vale se o símbolo existe; sem ele a âncora mudou).
    if (a.symbol && now !== null && (await hashAnchor(ctx.root, a.path)) === a.hash) continue;
    hashChanged = true;
  }
  // Para memórias empíricas, o dado é a âncora.
  for (const c of m.meta.checks) {
    if (c.kind !== "data" || !c.hash) continue;
    if ((await hashSource(ctx.root, c.target)) !== c.hash) hashChanged = true;
  }

  // 2. Verdade: roda os checks declarados.
  const results = [];
  for (const check of m.meta.checks) results.push({ check, result: await verifiers[check.kind](check, ctx) });

  const anyFail = results.some((r) => r.result.outcome === "fail");
  const decisive = results.some((r) => r.result.outcome === "pass");

  let next = m.meta.status;
  if (anyFail) next = "stale";
  else if (decisive) next = "active";
  else if (hashChanged) next = "suspect"; // sem check decisório + código ancorado mudou
  // 3. LLM (--llm): os suspect seguem para judgeSuspects (llm.ts), chamado pelo CLI.

  return { memory: m, next, results, hashChanged };
}

/**
 * Para `verify --fix`: grava o hash atual da fonte nos checks `data` que passaram,
 * para que o dado reconfirmado vire a nova base. Devolve true se algo mudou.
 */
export async function refreshDataHashes(r: VerifyReport, ctx: Ctx): Promise<boolean> {
  if (r.results.some((x) => x.result.outcome === "fail")) return false;
  let changed = false;
  for (const { check, result } of r.results) {
    if (check.kind !== "data" || result.outcome !== "pass") continue;
    const h = await hashSource(ctx.root, check.target);
    if (h && h !== check.hash) {
      check.hash = h;
      changed = true;
    }
  }
  return changed;
}

/**
 * Para `verify --fix`, passo 3 da cascata: memória sem `fail` e com algum `pass` grava o hash
 * atual das âncoras e dos dados e `verified` (by: deterministic). Só mexe quando algum hash
 * mudou, para não regravar a memória a cada execução. Devolve true se algo mudou.
 */
export async function refreshVerified(r: VerifyReport, ctx: Ctx): Promise<boolean> {
  if (r.results.some((x) => x.result.outcome === "fail")) return false;
  if (!r.results.some((x) => x.result.outcome === "pass")) return false;
  let changed = await refreshDataHashes(r, ctx);
  for (const a of r.memory.meta.anchors) {
    if (!("path" in a) || !a.hash) continue; // como em verifyMemory: âncora sem hash não é rastreada
    const h = await hashAnchor(ctx.root, a.path, a.symbol);
    if (h && h !== a.hash) {
      a.hash = h;
      changed = true;
    }
  }
  if (changed) r.memory.meta.verified = { at: today(), commit: headCommit(ctx.root), by: "deterministic" };
  return changed;
}

export async function runCascade(all: Memory[], ctx: Ctx, opts: CascadeOptions = {}): Promise<VerifyReport[]> {
  const out: VerifyReport[] = [];
  for (const m of selectMemories(all, opts.changed)) out.push(await verifyMemory(m, ctx));
  return out;
}
