import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { MAX_FILE_BYTES, OUTSIDE, globInside, readSource } from "./confine.js";
import { ParseTimeoutError, UnsupportedFormError, describeError, findSymbol, langOf } from "./symbols.js";

/** Remove comentários e espaços para que formatação, squash e rebase não mudem o hash. */
export function normalize(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/^[^\S\r\n]*#.*$/gm, "")
    .replace(/\s+/g, "");
}

export function hashText(src: string): string {
  return `sha256:${createHash("sha256").update(normalize(src)).digest("hex")}`;
}

/**
 * Hash de um trecho de símbolo: os comentários já saíram pelos nós do tree-sitter. Em TS/JS tira todo
 * espaço; em Python a indentação é sintaxe, então cada linha mantém a indentação inicial, reduz o espaço
 * interno ao que separa duas palavras (`return a`), perde o espaço do fim e as linhas vazias (inclusive as que só tinham comentário) saem.
 */
function hashSymbolText(src: string, python: boolean): string {
  const text = python
    ? src
        .split("\n")
        .map((l) => /^[ \t]*/.exec(l)![0] + l.trim().replace(/\s+/g, " ").replace(/ (?![\w$])|(?<![\w$]) /g, ""))
        .filter((l) => l.trim())
        .join("\n")
    : src.replace(/\s+/g, "");
  return `sha256:${createHash("sha256").update(text).digest("hex")}`;
}

/** Resultado de `hashAnchorDetailed`: `reason` só vem quando o hash não pôde ser calculado por uma falha (não por arquivo ou símbolo ausente). */
export interface AnchorHash {
  hash: string | null;
  reason?: string;
}

/**
 * Hash da âncora, com o motivo da falha. Com `symbol` em TS/JS/Python, cobre só as declarações do
 * símbolo (`hash: null` sem `reason` se ele ou o arquivo não existe); sem símbolo ou em outra
 * linguagem, o arquivo inteiro. Caminho fora da raiz, arquivo grande demais, parse lento e
 * gramática que não carrega dão `hash: null` com `reason`.
 */
export async function hashAnchorDetailed(root: string, path: string, symbol?: string): Promise<AnchorHash> {
  // o limite de tamanho vale só para o parse: sem símbolo ou em extensão não suportada, o arquivo inteiro (AC 14)
  const parse = !!symbol && !!langOf(path);
  const file = await readSource(root, path, parse ? MAX_FILE_BYTES : Infinity);
  if (file.status === "outside") return { hash: null, reason: OUTSIDE };
  if (file.status === "too-large") return { hash: null, reason: "arquivo grande demais para o parse" };
  if (file.status !== "ok") return { hash: null };
  const src = file.src;
  if (!parse) return { hash: hashText(src) };
  let decls;
  try {
    decls = await findSymbol(src, path, symbol);
  } catch (e) {
    // gramática não carrega ou parse lento: nunca grava um hash de outra natureza
    return { hash: null, reason: e instanceof ParseTimeoutError || e instanceof UnsupportedFormError ? e.message : describeError(e) };
  }
  return decls.length ? { hash: hashSymbolText(decls.map((d) => d.text).join("\n"), langOf(path) === "python") } : { hash: null };
}

/** Hash da âncora (ver `hashAnchorDetailed`); `null` quando não há hash. */
export async function hashAnchor(root: string, path: string, symbol?: string): Promise<string | null> {
  return (await hashAnchorDetailed(root, path, symbol)).hash;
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
