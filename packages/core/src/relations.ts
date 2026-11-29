import type { Anchor, Memory } from "./schema.js";

/** Especificidade da âncora que casa com o path: símbolo > path > glob > global. */
export const enum Specificity {
  Global = 0,
  Glob = 1,
  Path = 2,
  Symbol = 3,
}

/** Glob mínimo (`**`, `*`) sem dependência; o índice real pode trocar por picomatch. */
export function globToRegExp(glob: string): RegExp {
  const re = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*\/?/g, "\u0000")
    .replace(/\*/g, "[^/]*")
    .replace(/\u0000/g, ".*");
  return new RegExp(`^${re}$`);
}

export function anchorMatch(a: Anchor, path: string): Specificity | null {
  if ("glob" in a) return globToRegExp(a.glob).test(path) ? Specificity.Glob : null;
  if (a.path !== path) return null;
  return a.symbol ? Specificity.Symbol : Specificity.Path;
}

export function specificityFor(m: Memory, path: string): Specificity | null {
  if (m.meta.anchors.length === 0) return Specificity.Global;
  let best: Specificity | null = null;
  for (const a of m.meta.anchors) {
    const s = anchorMatch(a, path);
    if (s !== null && (best === null || s > best)) best = s;
  }
  return best;
}

/**
 * Memórias ativas que se aplicam a `path`, já resolvidas pela precedência do design doc:
 * remove as escondidas por `overrides` e ordena por especificidade > team > verificada mais recente.
 */
export function resolveForPath(all: Memory[], path: string): Memory[] {
  const applicable = all
    .filter((m) => m.meta.status === "active")
    .map((m) => ({ m, s: specificityFor(m, path) }))
    .filter((x): x is { m: Memory; s: Specificity } => x.s !== null);

  const hidden = new Set(applicable.flatMap((x) => x.m.meta.overrides));
  return applicable
    .filter((x) => !hidden.has(x.m.meta.id))
    .sort(
      (a, b) =>
        b.s - a.s ||
        Number(b.m.meta.scope === "team") - Number(a.m.meta.scope === "team") ||
        (b.m.meta.verified?.at ?? "").localeCompare(a.m.meta.verified?.at ?? ""),
    )
    .map((x) => x.m);
}

/** Âncoras sobrepostas: candidatas a conflito na escrita. */
export function overlaps(a: Memory, b: Memory): boolean {
  const paths = (m: Memory) =>
    m.meta.anchors.map((x) => ("glob" in x ? globToRegExp(x.glob) : x.path));
  for (const pa of paths(a))
    for (const pb of paths(b)) {
      if (typeof pa === "string" && typeof pb === "string" && pa === pb) return true;
      if (typeof pa === "string" && pb instanceof RegExp && pb.test(pa)) return true;
      if (pa instanceof RegExp && typeof pb === "string" && pa.test(pb)) return true;
      if (pa instanceof RegExp && pb instanceof RegExp && pa.source === pb.source) return true;
    }
  return false;
}
