import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { redact, type Memory } from "@ai-memory/core";
import { hashAnchor, hashSource } from "./hash.js";
import type { Ctx, VerifyReport } from "./types.js";

/** Mesmo formato do `Complete` do ingest: (system, user) → texto. Injetado pelo CLI. */
export type Complete = (system: string, user: string) => Promise<string>;

export const Verdict = z.discriminatedUnion("verdict", [
  z.object({ verdict: z.literal("still-true"), reason: z.string() }),
  z.object({ verdict: z.literal("false"), reason: z.string() }),
  z.object({ verdict: z.literal("rewrite"), reason: z.string(), text: z.string().refine((t) => t.trim() !== "") }),
]);
export type Verdict = z.infer<typeof Verdict>;

export const JUDGE_PROMPT = `Você confere se uma memória de um agente de código ainda é verdadeira depois de uma mudança no código.
Recebe o texto da memória, o diff dos arquivos ancorados desde a última verificação (quando há) e o código atual.
Responda SOMENTE com um objeto JSON, sem markdown, num destes formatos:
{"verdict": "still-true", "reason": string}  -- a mudança não afeta a regra
{"verdict": "false", "reason": string}       -- a regra deixou de valer
{"verdict": "rewrite", "reason": string, "text": string}  -- a ideia vale, mas um detalhe mudou; text é a memória reescrita
Regras:
- reason: uma frase, no idioma da memória, citando o que no código decide.
- text: mesmo tom e tamanho da memória original, só com o detalhe corrigido.
- Na dúvida entre still-true e rewrite, prefira still-true.`;

const pathAnchors = (m: Memory) => m.meta.anchors.flatMap((a) => ("path" in a ? [a.path] : []));

/** Vai ao LLM toda memória que termina suspect e tem ao menos uma âncora de arquivo. */
export const needsLlm = (r: VerifyReport) => r.next === "suspect" && pathAnchors(r.memory).length > 0;

const MAX_FILE_CHARS = 8000;
const clip = (t: string) => (t.length > MAX_FILE_CHARS ? t.slice(0, MAX_FILE_CHARS) + "\n[…]" : t);

function gitOut(root: string, args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return null;
  }
}

export async function buildJudgePrompt(m: Memory, root: string): Promise<string> {
  const paths = [...new Set(pathAnchors(m))];
  const parts = [`memória (${m.meta.type}, id ${m.meta.id}):\n${redact(m.body, root)}`];
  if (m.meta.verified?.commit) {
    const diff = gitOut(root, ["diff", m.meta.verified.commit, "--", ...paths]);
    if (diff?.trim()) parts.push(`diff desde ${m.meta.verified.commit}:\n${clip(redact(diff, root))}`);
  }
  for (const p of paths) {
    const src = await readFile(join(root, p), "utf8").catch(() => null);
    parts.push(src === null ? `arquivo ${p}: não existe mais` : `arquivo ${p} (atual):\n${clip(redact(src, root))}`);
  }
  // Redige cada parte antes do corte (um segredo partido no limite escaparia) e o todo depois.
  return redact(parts.join("\n\n"), root);
}

/**
 * Primeiro objeto JSON válido da resposta: tenta a partir de cada `{`, fechando em cada `}`
 * seguinte, então tolera cercas de markdown e texto em volta (inclusive com chaves). `null` se inválida.
 */
export function parseVerdict(raw: string): Verdict | null {
  for (let start = raw.indexOf("{"); start >= 0; start = raw.indexOf("{", start + 1)) {
    for (let end = raw.indexOf("}", start); end >= 0; end = raw.indexOf("}", end + 1)) {
      let obj: unknown;
      try {
        obj = JSON.parse(raw.slice(start, end + 1));
      } catch {
        continue;
      }
      const r = Verdict.safeParse(obj);
      if (r.success) return r.data;
      break; // objeto JSON que não é veredicto: tenta a partir do próximo `{`
    }
  }
  return null;
}

export const today = () => new Date().toISOString().slice(0, 10);

/** Commit atual do repo, ou `unknown` fora de um repositório git. */
export const headCommit = (root: string) => gitOut(root, ["rev-parse", "HEAD"])?.trim() || "unknown";

/** Memória proposta para o veredicto; não altera a original. */
export async function applyVerdict(m: Memory, v: Verdict, root: string): Promise<Memory> {
  const meta = structuredClone(m.meta);
  const out: Memory = { ...m, meta };
  if (v.verdict === "false") {
    meta.status = "stale";
  } else {
    meta.status = "active";
    if (v.verdict === "rewrite") out.body = v.text.trim();
    for (const a of meta.anchors) {
      if (!("path" in a)) continue;
      const h = await hashAnchor(root, a.path, a.symbol);
      if (h) a.hash = h;
    }
    for (const c of meta.checks) {
      if (c.kind !== "data") continue;
      const h = await hashSource(root, c.target);
      if (h) c.hash = h;
    }
  }
  meta.verified = { at: today(), commit: headCommit(root), by: "llm" };
  return out;
}

export interface LlmJudgement {
  report: VerifyReport;
  verdict?: Verdict;
  /** Ausente quando a chamada falhou ou a resposta foi inválida: a memória segue suspect. */
  proposed?: Memory;
  warning?: string;
}

/** Passo 5 da cascata: julga, em sequência, cada report que `needsLlm`. */
export async function judgeSuspects(reports: VerifyReport[], complete: Complete, ctx: Ctx): Promise<LlmJudgement[]> {
  const out: LlmJudgement[] = [];
  for (const report of reports.filter(needsLlm)) {
    let raw: string;
    try {
      raw = await complete(JUDGE_PROMPT, await buildJudgePrompt(report.memory, ctx.root));
    } catch (e) {
      out.push({ report, warning: `falha no LLM: ${(e as Error).message}` });
      continue;
    }
    const verdict = parseVerdict(raw);
    if (!verdict) {
      out.push({ report, warning: "resposta inválida do LLM" });
      continue;
    }
    out.push({ report, verdict, proposed: await applyVerdict(report.memory, verdict, ctx.root) });
  }
  return out;
}
