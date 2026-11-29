import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { join, relative, dirname } from "node:path";
import { parse, stringify } from "yaml";
import { Frontmatter, type Memory } from "./schema.js";

export const MEMORY_DIR = ".memory";
const FM = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/;

export function parseMemory(text: string, file: string): Memory {
  const m = FM.exec(text);
  if (!m) throw new Error(`${file}: frontmatter ausente`);
  const meta = Frontmatter.parse(parse(m[1]!));
  return { meta, body: m[2]!.trim(), file };
}

export function serializeMemory(mem: Memory): string {
  return `---\n${stringify(mem.meta).trimEnd()}\n---\n${mem.body}\n`;
}

export function memoryPath(root: string, mem: Pick<Memory, "meta">): string {
  return join(root, MEMORY_DIR, mem.meta.scope, mem.meta.type, `${mem.meta.id}.md`);
}

async function* walk(dir: string): AsyncGenerator<string> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory() && e.name !== "archive") yield* walk(p);
    else if (e.isFile() && e.name.endsWith(".md")) yield p;
  }
}

export async function loadAll(root: string): Promise<Memory[]> {
  const out: Memory[] = [];
  for await (const abs of walk(join(root, MEMORY_DIR))) {
    out.push(parseMemory(await readFile(abs, "utf8"), relative(root, abs)));
  }
  return out;
}

export async function save(root: string, mem: Memory): Promise<string> {
  const abs = memoryPath(root, mem);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, serializeMemory(mem));
  return abs;
}
