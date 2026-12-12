import { createRequire } from "node:module";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { clip } from "./confine.js";
import { Language, Parser, type Node } from "web-tree-sitter";

export type Lang = "typescript" | "tsx" | "javascript" | "python";

const byExt: Record<string, Lang> = {
  ".ts": "typescript",
  ".mts": "typescript",
  ".cts": "typescript",
  ".tsx": "tsx",
  ".js": "javascript",
  ".jsx": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".py": "python",
};

const wasm: Record<Lang, string> = {
  typescript: "tree-sitter-typescript/tree-sitter-typescript.wasm",
  tsx: "tree-sitter-typescript/tree-sitter-tsx.wasm",
  javascript: "tree-sitter-javascript/tree-sitter-javascript.wasm",
  python: "tree-sitter-python/tree-sitter-python.wasm",
};

export function langOf(path: string): Lang | null {
  return byExt[extname(path).toLowerCase()] ?? null;
}

/** Uma declaração do símbolo: o trecho (sem comentários) que entra no hash e, se chamável, a assinatura. */
export interface Decl {
  text: string;
  signature: string | null;
}

type Loader = (lang: Lang) => Promise<Language>;

const require = createRequire(import.meta.url);
let init: Promise<void> | null = null;
const defaultLoader: Loader = async (lang) => {
  init ??= Parser.init().catch((e) => {
    init = null; // não guarda a falha: a próxima chamada tenta de novo
    throw e;
  });
  await init;
  return Language.load(require.resolve(wasm[lang]));
};
let loader: Loader = defaultLoader;
const cache = new Map<Lang, Promise<Language>>();

/** Troca o carregador de gramáticas e esvazia o cache; `null` volta ao padrão. Usado nos testes. */
export function setLanguageLoader(l: Loader | null): void {
  loader = l ?? defaultLoader;
  cache.clear();
}

function language(lang: Lang): Promise<Language> {
  let p = cache.get(lang);
  if (!p) {
    p = loader(lang);
    const mine = p;
    // não guarda a falha (a próxima chamada tenta de novo), mas só apaga a própria entrada
    mine.catch(() => {
      if (cache.get(lang) === mine) cache.delete(lang);
    });
    cache.set(lang, p);
  }
  return p;
}

const PKG_ROOT = fileURLToPath(new URL("..", import.meta.url)).replace(/[\\/]$/, "");

/** Mensagem de erro para motivo: raiz do pacote vira `<pkg>`, demais caminhos absolutos somem, no máximo 200 caracteres. */
export function describeError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return clip(
    msg
      .split(PKG_ROOT).join("<pkg>")
      .replace(/(?<![\w.>])(?:[A-Za-z]:)?[\\/](?:[\w.@+~-]+[\\/])+[\w.@+~-]*/g, "<caminho>")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

/** O parse passou do tempo máximo e foi cancelado. */
export class ParseTimeoutError extends Error {
  constructor() {
    super("tempo de parse excedido");
  }
}

/** O símbolo não foi achado, mas o arquivo tem uma forma que o parser não resolve (nome de namespace composto ou string). */
export class UnsupportedFormError extends Error {
  constructor() {
    super("forma não suportada: namespace composto ou módulo com nome em string");
  }
}

/** Tempo máximo de um parse (2 s). */
export const PARSE_TIMEOUT_MS = 2000;
let parseTimeoutMs = PARSE_TIMEOUT_MS;
/** Troca o tempo máximo do parse; `null` volta ao padrão. Usado nos testes. */
export function setParseTimeout(ms: number | null): void {
  parseTimeoutMs = ms ?? PARSE_TIMEOUT_MS;
}

/**
 * Declarações de `name` (top-level ou `Classe.metodo`) em `src`, em ordem de fonte.
 * Lança se a gramática não carrega ou o parse passa do tempo (`ParseTimeoutError`); quem chama decide o que fazer.
 */
export async function findSymbol(src: string, path: string, name: string): Promise<Decl[]> {
  const lang = langOf(path);
  if (!lang) throw new Error(`linguagem não suportada: ${path}`);
  const language_ = await language(lang);
  const parser = new Parser();
  try {
    parser.setLanguage(language_);
    const deadline = performance.now() + parseTimeoutMs;
    // o callback devolve true para cancelar; os tipos da 0.25 o declaram como void
    const progressCallback = (() => performance.now() > deadline) as unknown as () => void;
    const tree = parser.parse(src, null, { progressCallback });
    if (!tree) throw new ParseTimeoutError(); // sem progressCallback o parse nunca devolve null aqui
    try {
      const parts = name.split(".");
      if (parts.length > 2 || parts.some((x) => !x)) return [];
      const [owner, member] = parts.length === 2 ? parts : [null, name];
      const skipped = { v: false };
      const top = lang === "python" ? pyTop(tree.rootNode) : jsTop(tree.rootNode, skipped);
      let out: Decl[];
      if (!owner) out = top.filter((d) => d.name === member).map((d) => d.decl);
      else {
        out = [];
        for (const d of top) if (d.name === owner && d.members) out.push(...d.members(member!));
      }
      if (!out.length && skipped.v) throw new UnsupportedFormError();
      return out;
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
}

interface Top {
  name: string;
  decl: Decl;
  members?: (name: string) => Decl[];
}

/** Texto do nó sem os nós `comment` do tree-sitter (não por regex: `//` de Python e `#n` de TS não são comentário). */
function txt(n: Node): string {
  const cs = n.descendantsOfType("comment").filter((c): c is Node => c !== null);
  let out = "";
  let at = n.startIndex;
  for (const c of cs) {
    out += n.tree.rootNode.text.slice(at, c.startIndex);
    at = c.endIndex;
  }
  return out + n.tree.rootNode.text.slice(at, n.endIndex);
}

const named = (n: Node): Node[] => n.namedChildren.filter((c): c is Node => c !== null);

function sig(params: Node | null, ret: Node | null, arrow: "=>" | "->", tparams: Node | null = null): string | null {
  if (!params) return null;
  const p = (tparams?.text ?? "") + (params.type === "identifier" ? `(${params.text})` : params.text);
  const r = ret?.text.replace(/^:\s*/, "");
  return r ? `${p} ${arrow} ${r}` : p;
}

const FN_VALUES = ["arrow_function", "function_expression", "function", "generator_function"];
const jsSig = (n: Node) => sig(n.childForFieldName("parameters") ?? n.childForFieldName("parameter"), n.childForFieldName("return_type"), "=>", n.childForFieldName("type_parameters"));

/** Getter/setter: a keyword anônima `get`/`set` antes do nome; não é chamável. */
const isAccessor = (c: Node) => c.children.some((k) => k && !k.isNamed && (k.type === "get" || k.type === "set"));
const methodSig = (c: Node) => (isAccessor(c) ? null : jsSig(c));

/** Statements de nível de módulo, entrando em `if`/`try` (sem entrar em funções ou classes). */
function jsFlat(nodes: Node[]): Node[] {
  const out: Node[] = [];
  for (const n of nodes) {
    if (["if_statement", "try_statement", "statement_block", "else_clause", "catch_clause", "finally_clause"].includes(n.type)) {
      out.push(...jsFlat(named(n).filter((c) => !["parenthesized_expression", "identifier"].includes(c.type))));
    } else out.push(n);
  }
  return out;
}

function jsTop(root: Node, skipped: { v: boolean }): Top[] {
  return jsDecls(jsFlat(named(root)), skipped);
}

/** `skipped.v` fica true quando um `namespace`/`module` de topo tem nome que não é identificador simples. */
function jsDecls(nodes: Node[], skipped: { v: boolean } = { v: false }): Top[] {
  const out: Top[] = [];
  for (let n of nodes) {
    if (n.type === "export_statement") {
      const inner = n.childForFieldName("declaration") ?? n.childForFieldName("value");
      if (!inner) continue;
      n = inner;
    }
    if (n.type === "expression_statement" && named(n)[0]?.type === "internal_module") n = named(n)[0]!;
    if (n.type === "ambient_declaration") {
      const inner = named(n).find((c) => c.type !== "comment");
      if (!inner) continue;
      n = inner;
    }
    const name = n.childForFieldName("name")?.text;
    switch (n.type) {
      case "internal_module":
      case "module": {
        const id = n.childForFieldName("name");
        const body = n.childForFieldName("body");
        if (id?.type !== "identifier") {
          skipped.v = true;
          break;
        }
        if (!body) break;
        const inner = jsDecls(jsFlat(named(body)));
        out.push({ name: id.text, decl: { text: txt(n), signature: null }, members: (m) => inner.filter((d) => d.name === m).map((d) => d.decl) });
        break;
      }
      case "function_declaration":
      case "generator_function_declaration":
      case "function_signature":
      case "function_expression":
        if (name) out.push({ name, decl: { text: txt(n), signature: jsSig(n) } });
        break;
      case "class_declaration":
      case "abstract_class_declaration":
      case "class": {
        if (!name) break;
        const body = n.childForFieldName("body");
        out.push({
          name,
          decl: { text: txt(n), signature: null },
          members: (m) =>
            (body ? named(body) : [])
              .flatMap((c): Decl[] => {
                if (c.type === "method_definition" || c.type === "method_signature" || c.type === "abstract_method_signature") {
                  return c.childForFieldName("name")?.text === m ? [{ text: txt(c), signature: methodSig(c) }] : [];
                }
                // campo com função: `m = () => ...` (TS: public_field_definition, JS: field_definition)
                if (c.type === "public_field_definition" || c.type === "field_definition") {
                  const key = c.childForFieldName("name") ?? c.childForFieldName("property");
                  const value = c.childForFieldName("value");
                  if (key?.text === m && value && FN_VALUES.includes(value.type)) return [{ text: txt(c), signature: jsSig(value) }];
                }
                return [];
              }),
        });
        break;
      }
      case "interface_declaration":
      case "type_alias_declaration":
      case "enum_declaration":
        if (name) out.push({ name, decl: { text: txt(n), signature: null } });
        break;
      case "lexical_declaration":
      case "variable_declaration":
        for (const v of named(n)) {
          if (v.type !== "variable_declarator") continue;
          const id = v.childForFieldName("name");
          if (id?.type !== "identifier") continue;
          const value = v.childForFieldName("value");
          const fn = value && FN_VALUES.includes(value.type);
          out.push({ name: id.text, decl: { text: `${n.child(0)?.text ?? ""} ${txt(v)}`, signature: fn ? jsSig(value) : null } });
        }
        break;
    }
  }
  return out;
}

function pyDef(n: Node): { def: Node; whole: Node } | null {
  if (n.type === "decorated_definition") {
    const def = n.childForFieldName("definition");
    return def ? { def, whole: n } : null;
  }
  return n.type === "function_definition" || n.type === "class_definition" ? { def: n, whole: n } : null;
}

const pySig = (def: Node) => sig(def.childForFieldName("parameters"), def.childForFieldName("return_type"), "->", def.childForFieldName("type_parameters"));

const PY_BLOCKS = ["if_statement", "try_statement", "with_statement", "block", "else_clause", "elif_clause", "except_clause", "except_group_clause", "finally_clause"];
/** Statements de nível de módulo, entrando em `if`/`try`/`with` (sem entrar em funções ou classes). */
function pyFlat(nodes: Node[]): Node[] {
  return nodes.flatMap((n) => (PY_BLOCKS.includes(n.type) ? pyFlat(named(n)) : [n]));
}

function pyTop(root: Node): Top[] {
  const out: Top[] = [];
  for (const n of pyFlat(named(root))) {
    const d = pyDef(n);
    const name = d?.def.childForFieldName("name")?.text;
    if (!d || !name) continue;
    if (d.def.type === "function_definition") {
      out.push({ name, decl: { text: txt(d.whole), signature: pySig(d.def) } });
      continue;
    }
    const body = d.def.childForFieldName("body");
    out.push({
      name,
      decl: { text: txt(d.whole), signature: null },
      members: (m) =>
        (body ? named(body) : [])
          .map(pyDef)
          .filter((x): x is { def: Node; whole: Node } => x?.def.type === "function_definition" && x.def.childForFieldName("name")?.text === m)
          .map((x) => ({ text: txt(x.whole), signature: pySig(x.def) })),
    });
  }
  return out;
}

/** Forma comparável de uma assinatura: espaço só onde separa dois tokens de palavra; sem vírgula final antes de `)` e `>`. */
export function normalizeSignature(s: string): string {
  return s
    .trim()
    .replace(/\s+/g, " ")
    .replace(/ (?![\w$])|(?<![\w$]) /g, "")
    .replace(/,(?=[)>])/g, "");
}
