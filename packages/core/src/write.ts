import { unlink } from "node:fs/promises";
import { join, posix } from "node:path";
import { overlaps } from "./relations.js";
import { save } from "./store.js";
import type { Anchor, Memory } from "./schema.js";

// ---------- texto ----------

export function slugify(text: string, max = 48): string {
  const s = text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
  return s || "memory";
}

const words = (s: string) =>
  new Set(
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2),
  );

/** Similaridade lexical (Jaccard sobre palavras). */
export function similarity(a: string, b: string): number {
  const wa = words(a);
  const wb = words(b);
  if (!wa.size || !wb.size) return 0;
  let inter = 0;
  for (const w of wa) if (wb.has(w)) inter++;
  return inter / (wa.size + wb.size - inter);
}

// ---------- segredos e redaction ----------

const SECRET_PATTERNS: Array<[string, RegExp]> = [
  ["aws-key", /\bAKIA[0-9A-Z]{16}\b/],
  ["github-token", /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ["anthropic/openai key", /\bsk-[A-Za-z0-9_-]{20,}\b/],
  ["slack-token", /\bxox[abpors]-[A-Za-z0-9-]{10,}\b/],
  ["private-key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["assignment", /\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*['"]?[^\s'"]{8,}/i],
];

function entropy(s: string): number {
  const f = new Map<string, number>();
  for (const c of s) f.set(c, (f.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of f.values()) h -= (n / s.length) * Math.log2(n / s.length);
  return h;
}

/** Regex + entropia. Devolve o motivo de cada achado (sem o segredo). */
export function detectSecrets(text: string): string[] {
  const found = SECRET_PATTERNS.filter(([, re]) => re.test(text)).map(([n]) => n);
  for (const tok of text.match(/[A-Za-z0-9+/=_-]{32,}/g) ?? [])
    if (entropy(tok) > 4.5 && /[0-9]/.test(tok) && /[A-Za-z]/.test(tok)) {
      found.push("token de alta entropia");
      break;
    }
  return found;
}

/** Remove segredos e paths absolutos antes de gravar ou mandar para LLM. */
export function redact(text: string, root?: string): string {
  let out = text;
  if (root) out = out.split(root + "/").join("").split(root).join(".");
  for (const [, re] of SECRET_PATTERNS) out = out.replace(new RegExp(re.source, re.flags + "g"), "[REDACTED]");
  return out.replace(/(?:\/home|\/Users)\/[^\s/]+/g, "~");
}

// ---------- conflito na escrita ----------

const NEG = /\b(n[ãa]o|nunca|jamais|evite|proibido|never|don'?t|do not|avoid|must not)\b/i;

/** Heurística: âncoras sobrepostas, assunto parecido e polaridade oposta. */
export function contradicts(a: Memory, b: Memory): boolean {
  if (!overlaps(a, b)) return false;
  return similarity(a.body, b.body) >= 0.2 && NEG.test(a.body) !== NEG.test(b.body);
}

function maxSpecificity(m: Memory): number {
  return Math.max(0, ...m.meta.anchors.map((a) => ("glob" in a ? 1 : a.symbol ? 3 : 2)));
}

export interface ConflictResolution {
  overrides: string[];
  suspectWith: string[];
}

/** Candidata mais específica → overrides; mesma especificidade → suspect para revisão humana. */
export function resolveConflicts(cand: Memory, existing: Memory[]): ConflictResolution {
  const r: ConflictResolution = { overrides: [], suspectWith: [] };
  for (const e of existing) {
    if (e.meta.id === cand.meta.id || e.meta.status !== "active" || !contradicts(cand, e)) continue;
    if (maxSpecificity(cand) > maxSpecificity(e)) r.overrides.push(e.meta.id);
    else r.suspectWith.push(e.meta.id);
  }
  return r;
}

// ---------- dedup ----------

const anchorKey = (a: Anchor) => ("glob" in a ? `g:${a.glob}` : `p:${a.path}#${a.symbol ?? ""}`);

/** Mesma âncora (ou ambas globais) + texto parecido. */
export function findDuplicate(cand: Memory, existing: Memory[], threshold = 0.5): Memory | undefined {
  const ck = new Set(cand.meta.anchors.map(anchorKey));
  return existing.find((e) => {
    if (e.meta.type !== cand.meta.type) return false;
    const ek = e.meta.anchors.map(anchorKey);
    const sameAnchor = ck.size === 0 ? ek.length === 0 : ek.some((k) => ck.has(k));
    return sameAnchor && similarity(e.body, cand.body) >= threshold;
  });
}

/** Repetição: confiança sobe e a evidência nova entra sem duplicar. */
export function reinforce(target: Memory, from: Memory): Memory {
  const refs = new Set(target.meta.evidence.map((e) => e.ref));
  const evidence = [...target.meta.evidence, ...from.meta.evidence.filter((e) => !refs.has(e.ref))];
  const added = evidence.length - target.meta.evidence.length;
  const confidence = Math.min(1, +(target.meta.confidence + 0.1 * added).toFixed(2));
  return { ...target, meta: { ...target.meta, evidence, confidence } };
}

// ---------- promoção ----------

/** Candidata a team: evidência em 2 sessões diferentes ou evidência de git. */
export function promotionReason(m: Memory): string | null {
  if (m.meta.evidence.some((e) => e.source === "git" || e.source === "pr-review")) return "evidência de git";
  const sessions = new Set(
    m.meta.evidence.filter((e) => e.source === "transcript").map((e) => e.ref.split("/")[0]),
  );
  return sessions.size >= 2 ? `${sessions.size} sessões` : null;
}

export async function promote(root: string, m: Memory): Promise<string> {
  if (m.meta.scope === "team") throw new Error(`${m.meta.id} já é team`);
  const from = join(root, m.file);
  const next: Memory = { ...m, meta: { ...m.meta, scope: "team" } };
  const to = await save(root, next);
  if (from !== to) await unlink(from);
  return to;
}

// ---------- gc (fusão) ----------

function anchorDir(a: Anchor): string {
  if ("glob" in a) return a.glob.replace(/\/?\*\*.*$/, "").replace(/\/[^/]*\*[^/]*$/, "");
  return posix.dirname(a.path);
}

function commonDir(dirs: string[]): string {
  const parts = dirs.map((d) => (d === "." ? [] : d.split("/")));
  const out: string[] = [];
  for (let i = 0; parts.every((p) => i < p.length && p[i] === parts[0]![i]); i++) out.push(parts[0]![i]!);
  return out.join("/");
}

export interface MergePlan {
  merged: Memory;
  sources: Memory[];
}

/** Agrupa memórias ativas do mesmo tipo, com âncoras irmãs (mesmo diretório) e texto parecido. */
export function planMerges(all: Memory[], threshold = 0.5): MergePlan[] {
  const pool = all.filter((m) => m.meta.status === "active" && m.meta.anchors.length > 0);
  const used = new Set<string>();
  const plans: MergePlan[] = [];
  for (const m of pool) {
    if (used.has(m.meta.id)) continue;
    const dir = commonDir(m.meta.anchors.map(anchorDir));
    const group = [m];
    for (const o of pool) {
      if (o === m || used.has(o.meta.id) || o.meta.type !== m.meta.type) continue;
      const od = commonDir(o.meta.anchors.map(anchorDir));
      if (od !== dir || !dir) continue;
      if (group.every((g) => similarity(g.body, o.body) >= threshold)) group.push(o);
    }
    if (group.length < 2) continue;
    group.forEach((g) => used.add(g.meta.id));
    plans.push({ merged: mergeGroup(group, dir), sources: group });
  }
  return plans;
}

function mergeGroup(group: Memory[], dir: string): Memory {
  const best = [...group].sort((a, b) => b.meta.confidence - a.meta.confidence)[0]!;
  const refs = new Set<string>();
  const evidence = group.flatMap((g) => g.meta.evidence).filter((e) => !refs.has(e.ref) && refs.add(e.ref));
  const uniq = <T>(xs: T[]) => [...new Set(xs)];
  const ids = new Set(group.map((g) => g.meta.id));
  const scope = group.every((g) => g.meta.scope === "team") ? "team" : "local";
  return {
    body: best.body,
    file: "",
    meta: {
      ...best.meta,
      id: `${best.meta.id}-merged`,
      scope,
      status: "active",
      confidence: Math.max(...group.map((g) => g.meta.confidence)),
      anchors: [{ glob: `${dir}/**` }],
      checks: group.flatMap((g) => g.meta.checks).filter((c, i, a) => a.findIndex((x) => JSON.stringify(x) === JSON.stringify(c)) === i),
      evidence,
      verified: undefined,
      supersedes: uniq(group.map((g) => g.meta.id)),
      overrides: uniq(group.flatMap((g) => g.meta.overrides)).filter((id) => !ids.has(id)),
      related: uniq(group.flatMap((g) => g.meta.related)).filter((id) => !ids.has(id)),
      tags: uniq(group.flatMap((g) => g.meta.tags)),
    },
  };
}

/** Grava a fundida e marca as antigas como superseded, no mesmo arquivo. */
export async function applyMerge(root: string, plan: MergePlan): Promise<string> {
  const p = await save(root, plan.merged);
  for (const s of plan.sources) await save(root, { ...s, meta: { ...s.meta, status: "superseded" } });
  return p;
}
