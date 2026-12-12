import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, resolve, sep } from "node:path";
import fg from "fast-glob";

/** Motivo padrão quando um `path`/`target` do frontmatter aponta para fora da raiz do repositório. */
export const OUTSIDE = "caminho fora do repositório";
/** Limite de caracteres de trecho ecoado em motivo (assinatura, valor lido, mensagem de erro). */
export const MAX_REASON_CHARS = 200;
/** Trunca `s` a `max` caracteres, com `…` no fim quando cortou. */
export const clip = (s: string, max = MAX_REASON_CHARS): string => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** Tamanho máximo de arquivo que os verificadores leem para parse ou regex (2 MiB). */
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

const within = (root: string, p: string) => p === root || p.startsWith(root.endsWith(sep) ? root : root + sep);

/** Realpath do arquivo, ou do ancestral existente mais próximo mais o resto (arquivo ainda ausente). */
async function realOrAncestor(p: string): Promise<string | null> {
  let cur = p;
  let rest = "";
  for (;;) {
    try {
      return rest ? resolve(await realpath(cur), rest) : await realpath(cur);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT" && (e as NodeJS.ErrnoException).code !== "ENOTDIR") return null;
      const parent = resolve(cur, "..");
      if (parent === cur) return null;
      rest = rest ? `${cur.slice(parent.length + 1)}${sep}${rest}` : cur.slice(parent.length + 1);
      cur = parent;
    }
  }
}

/**
 * Resolve `rel` dentro de `root`: rejeita caminho absoluto, `..` que escapa e symlink cujo destino
 * sai da raiz (confere com `realpath` do arquivo e da raiz). Devolve o caminho absoluto, ou null se fora.
 */
export async function resolveInside(root: string, rel: string): Promise<string | null> {
  if (!rel || rel.includes("\0") || isAbsolute(rel) || /^[A-Za-z]:/.test(rel)) return null;
  const base = resolve(root);
  const full = resolve(base, rel);
  if (!within(base, full)) return null;
  let realRoot: string;
  try {
    realRoot = await realpath(base);
  } catch {
    return null;
  }
  const real = await realOrAncestor(full);
  return real && within(realRoot, real) ? full : null;
}

/** Padrão de glob que não pode sair da raiz: sem segmento `..`, sem caminho absoluto. */
export function globIsConfined(pattern: string): boolean {
  if (!pattern || pattern.includes("\0") || isAbsolute(pattern) || /^[A-Za-z]:/.test(pattern) || pattern.startsWith("~")) return false;
  return !pattern.split(/[\\/]/).some((seg) => seg === "..");
}

/**
 * Glob confinado à raiz: null se o padrão escapa; senão os arquivos (ordenados). Não segue symlink de
 * diretório, mas lista symlink de arquivo e deixa o realpath decidir: destino dentro da raiz fica,
 * fora da raiz é descartado. Com `onlyFiles` (padrão), diretório e symlink quebrado ficam de fora.
 */
export async function globInside(root: string, pattern: string, opts: { onlyFiles?: boolean } = {}): Promise<string[] | null> {
  if (!globIsConfined(pattern)) return null;
  const onlyFiles = opts.onlyFiles ?? true;
  const hits = await fg(pattern, { cwd: root, dot: true, followSymbolicLinks: false, onlyFiles: false });
  const ok: string[] = [];
  for (const h of hits) {
    const abs = await resolveInside(root, h);
    if (!abs) continue;
    if (onlyFiles) {
      try {
        if (!(await stat(abs)).isFile()) continue;
      } catch {
        continue;
      }
    }
    ok.push(h);
  }
  return ok.sort();
}

export type Source = { status: "ok"; src: string } | { status: "outside" | "missing" | "too-large" };

/** Lê um arquivo de texto confinado à raiz e limitado a `maxBytes` (padrão `MAX_FILE_BYTES`). */
export async function readSource(root: string, rel: string, maxBytes = MAX_FILE_BYTES): Promise<Source> {
  const abs = await resolveInside(root, rel);
  if (!abs) return { status: "outside" };
  try {
    const st = await stat(abs);
    if (!st.isFile()) return { status: "missing" };
    if (st.size > maxBytes) return { status: "too-large" };
    return { status: "ok", src: await readFile(abs, "utf8") };
  } catch {
    return { status: "missing" };
  }
}
