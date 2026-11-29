import type { Memory } from "./schema.js";

export const START = "<!-- ai-memory:start -->";
export const END = "<!-- ai-memory:end -->";

/** Aproximação barata; trocar por um tokenizer se o orçamento ficar apertado. */
export const approxTokens = (s: string) => Math.ceil(s.length / 4);

export interface CompileOptions {
  budgetTokens?: number;
  now?: Date;
  uses?: Map<string, number>;
}

/** score = confiança × verificada × log(1 + usos) × recência */
export function score(m: Memory, opts: CompileOptions = {}): number {
  const now = opts.now ?? new Date();
  const verified = m.meta.verified ? 1 : 0.6;
  const uses = Math.log(2 + (opts.uses?.get(m.meta.id) ?? 0));
  const ref = m.meta.verified?.at ?? m.meta.created;
  const days = (now.getTime() - new Date(ref).getTime()) / 864e5;
  const recency = Math.pow(0.5, Math.max(0, days) / 90);
  return m.meta.confidence * verified * uses * recency;
}

const GLOBAL_TYPES = new Set(["convention", "decision", "env-fact"]);

export function compileBlock(all: Memory[], opts: CompileOptions = {}): string {
  const budget = opts.budgetTokens ?? 1500;
  const eligible = all
    .filter((m) => m.meta.status === "active" && m.meta.anchors.length === 0 && GLOBAL_TYPES.has(m.meta.type))
    .sort((a, b) => score(b, opts) - score(a, opts));

  const lines: string[] = [];
  let used = 0;
  for (const m of eligible) {
    const line = `- ${m.body.split("\n")[0]} _(${m.meta.type}, ${m.meta.id})_`;
    const t = approxTokens(line);
    if (used + t > budget) break;
    lines.push(line);
    used += t;
  }
  return [START, "## Memória do projeto (gerado por ai-memory, não edite)", "", ...lines, END].join("\n");
}

/** Substitui só o bloco gerenciado; acrescenta no fim se ainda não existir. */
export function injectBlock(doc: string, block: string): string {
  const s = doc.indexOf(START);
  const e = doc.indexOf(END);
  if (s !== -1 && e > s) return doc.slice(0, s) + block + doc.slice(e + END.length);
  return `${doc.trimEnd()}\n\n${block}\n`;
}
