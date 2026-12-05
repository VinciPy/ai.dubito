import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { MEMORY_DIR } from "./store.js";
import { approxTokens } from "./compile.js";
import type { Anchor, Memory } from "./schema.js";

/** Versão do formato lido por crates/hook. Mude junto dos dois lados. */
export const INDEX_VERSION = 1;
export const INDEX_FILE = ".index.json";

export interface IndexEntry {
  id: string;
  scope: "team" | "local";
  verifiedAt: string;
  overrides: string[];
  anchors: Anchor[];
  /** Linha já pronta para o contexto do hook. */
  line: string;
  tokens: number;
}

export interface MemoryIndex {
  version: number;
  entries: IndexEntry[];
}

/** Só memórias ativas com âncoras: o hook não injeta memórias globais. */
export function buildIndex(all: Memory[]): MemoryIndex {
  const entries = all
    .filter((m) => m.meta.status === "active" && m.meta.anchors.length > 0)
    .map((m) => {
      const line = `- [${m.meta.type}] ${m.body.replace(/\s+/g, " ")}`;
      return {
        id: m.meta.id,
        scope: m.meta.scope,
        verifiedAt: m.meta.verified?.at ?? "",
        overrides: m.meta.overrides,
        anchors: m.meta.anchors,
        line,
        tokens: approxTokens(line),
      };
    });
  return { version: INDEX_VERSION, entries };
}

export async function writeIndex(root: string, all: Memory[]): Promise<string> {
  const dir = join(root, MEMORY_DIR);
  await mkdir(dir, { recursive: true });
  const p = join(dir, INDEX_FILE);
  await writeFile(p, JSON.stringify(buildIndex(all)));
  return p;
}
