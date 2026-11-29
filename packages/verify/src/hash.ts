import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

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
