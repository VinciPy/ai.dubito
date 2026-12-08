import { z } from "zod";

export const MemoryType = z.enum(["convention", "decision", "gotcha", "procedure", "env-fact"]);
export const Scope = z.enum(["team", "local"]);
export const Status = z.enum(["active", "suspect", "stale", "superseded"]);

/** Âncora com hash (reavaliada por diff) ou glob (só gatilho do hook, sem hash). */
export const Anchor = z.union([
  z.object({
    path: z.string(),
    symbol: z.string().optional(),
    hash: z.string().regex(/^sha256:[0-9a-f]+$/).optional(),
  }),
  z.object({ glob: z.string() }),
]);

export const CheckKind = z.enum([
  "path-exists",
  "anchor-hash",
  "json-path",
  "symbol-exists",
  "symbol-signature",
  "grep",
  "command",
  "data",
]);

/** Expectativa numérica do check `data`, avaliada sobre a coluna `v`. */
export const DataExpect = z
  .object({
    gt: z.number().optional(),
    gte: z.number().optional(),
    lt: z.number().optional(),
    lte: z.number().optional(),
    eq: z.number().optional(),
    between: z.tuple([z.number(), z.number()]).optional(),
  })
  .refine((e) => Object.values(e).some((v) => v !== undefined), "expect precisa de ao menos um operador");

export const Hysteresis = z
  .object({ fail_below: z.number().optional(), fail_above: z.number().optional(), pass_above: z.number().optional(), pass_below: z.number().optional() })
  .refine((h) => Object.values(h).some((v) => v !== undefined), "hysteresis vazia");

/**
 * Para `data`, `target` é o arquivo (ou glob) de dados versionado e `query`
 * é um SQL sobre a tabela `source` que devolve uma linha com `v` e `n`.
 */
export const Check = z
  .object({
    kind: CheckKind,
    target: z.string(),
    expect: z.unknown().optional(),
    query: z.string().optional(),
    min_n: z.number().int().nonnegative().optional(),
    hysteresis: Hysteresis.optional(),
    /** Só `data`: hash dos arquivos de `target` quando a memória foi verificada. */
    hash: z.string().regex(/^sha256:[0-9a-f]+$/).optional(),
  })
  .superRefine((c, ctx) => {
    if (c.kind !== "data") return;
    if (!c.query) ctx.addIssue({ code: "custom", path: ["query"], message: "check data precisa de query" });
    const e = DataExpect.safeParse(c.expect);
    if (!e.success) ctx.addIssue({ code: "custom", path: ["expect"], message: "check data precisa de expect { gt|gte|lt|lte|eq|between }" });
  });

export const Evidence = z.object({
  source: z.enum(["transcript", "git", "pr-review", "ci", "manual"]),
  ref: z.string(),
  quote: z.string().optional(),
});

const isoDate = z.union([z.string(), z.date()]).transform((d) =>
  typeof d === "string" ? d : d.toISOString().slice(0, 10),
);

export const Frontmatter = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  type: MemoryType,
  scope: Scope,
  status: Status.default("active"),
  confidence: z.number().min(0).max(1).default(0.5),
  anchors: z.array(Anchor).default([]),
  checks: z.array(Check).default([]),
  evidence: z.array(Evidence).default([]),
  created: isoDate,
  verified: z
    .object({ at: isoDate, commit: z.string(), by: z.enum(["deterministic", "llm", "human"]) })
    .optional(),
  supersedes: z.array(z.string()).default([]),
  /** Exceção declarada: vale no escopo desta e esconde a outra. */
  overrides: z.array(z.string()).default([]),
  /** Só informativo. */
  related: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
});

export type Frontmatter = z.infer<typeof Frontmatter>;
export type Anchor = z.infer<typeof Anchor>;
export type Check = z.infer<typeof Check>;
export type DataExpect = z.infer<typeof DataExpect>;
export type Hysteresis = z.infer<typeof Hysteresis>;

export interface Memory {
  meta: Frontmatter;
  body: string;
  /** Caminho do arquivo relativo à raiz do repo. */
  file: string;
}

/** Regras do design doc que o zod sozinho não expressa. */
export function lint(m: Memory): string[] {
  const errs: string[] = [];
  if (m.meta.type === "decision" && !/por qu[eê]|why/i.test(m.body))
    errs.push(`${m.meta.id}: decision precisa de um parágrafo "Por quê"`);
  if (m.meta.type === "gotcha" && m.meta.evidence.length === 0)
    errs.push(`${m.meta.id}: gotcha precisa de ao menos uma evidência`);
  return errs;
}
