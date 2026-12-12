import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { globInside, resolveInside } from "./confine.js";
import { findSymbol, langOf } from "./symbols.js";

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

/** Hash de um trecho de símbolo: os comentários já saíram pelos nós do tree-sitter, só resta tirar o espaço. */
function hashSymbolText(src: string): string {
  return `sha256:${createHash("sha256").update(src.replace(/\s+/g, "")).digest("hex")}`;
}

/**
 * Hash da âncora. Com `symbol` em TS/JS/Python, cobre só as declarações do símbolo (null se ele
 * não existe ou a gramática não carrega); sem símbolo ou em outra linguagem, o arquivo inteiro.
 */
export async function hashAnchor(root: string, path: string, symbol?: string): Promise<string | null> {
  const abs = await resolveInside(root, path);
  if (!abs) return null;
  let src: string;
  try {
    src = await readFile(abs, "utf8");
  } catch {
    return null;
  }
  if (!symbol || !langOf(path)) return hashText(src);
  let decls;
  try {
    decls = await findSymbol(src, path, symbol);
  } catch {
    return null; // gramática não carrega: nunca grava um hash de outra natureza
  }
  return decls.length ? hashSymbolText(decls.map((d) => d.text).join("\n")) : null;
}

/**
 * Hash dos arquivos de dados de um check `data` (arquivo ou glob). Usa os bytes crus,
 * sem normalizar, e inclui o caminho de cada arquivo; null se nenhum arquivo casar.
 */
export async function hashSource(root: string, target: string): Promise<string | null> {
  const files = await globInside(root, target);
  if (!files || files.length === 0) return null;
  const h = createHash("sha256");
  for (const f of files) {
    h.update(f).update("\0");
    h.update(await readFile(join(root, f))).update("\0");
  }
  return `sha256:${h.digest("hex")}`;
}
