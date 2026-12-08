import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fg from "fast-glob";

/** Remove comentários e espaços para que formatação, squash e rebase não mudem o hash. */
export function normalize(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/^\s*#.*$/gm, "")
    .replace(/\s+/g, "");
}

export function hashText(src: string): string {
  return `sha256:${createHash("sha256").update(normalize(src)).digest("hex")}`;
}

/** Hash do arquivo inteiro; com símbolo, o trecho virá do tree-sitter na Fase 2. */
export async function hashAnchor(root: string, path: string, _symbol?: string): Promise<string | null> {
  try {
    return hashText(await readFile(join(root, path), "utf8"));
  } catch {
    return null;
  }
}

/**
 * Hash dos arquivos de dados de um check `data` (arquivo ou glob). Usa os bytes crus,
 * sem normalizar, e inclui o caminho de cada arquivo; null se nenhum arquivo casar.
 */
export async function hashSource(root: string, target: string): Promise<string | null> {
  const files = (await fg(target, { cwd: root, dot: true })).sort();
  if (files.length === 0) return null;
  const h = createHash("sha256");
  for (const f of files) {
    h.update(f).update("\0");
    h.update(await readFile(join(root, f))).update("\0");
  }
  return `sha256:${h.digest("hex")}`;
}
