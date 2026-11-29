import { loadAll, resolveForPath, approxTokens } from "@ai-memory/core";
import { relative, isAbsolute } from "node:path";

interface HookInput {
  tool_name?: string;
  tool_input?: { file_path?: string };
  cwd?: string;
}

const MAX_MEMORIES = 5;
const MAX_TOKENS = 400;

/** Lê o JSON do PreToolUse no stdin e devolve contexto adicional. Nunca bloqueia a edição. */
export async function preEdit(stdin: string, root = process.cwd()): Promise<string> {
  let input: HookInput;
  try {
    input = JSON.parse(stdin);
  } catch {
    return "";
  }
  const fp = input.tool_input?.file_path;
  if (!fp) return "";
  const path = isAbsolute(fp) ? relative(input.cwd ?? root, fp) : fp;

  // TODO(fase 2): ler de .memory/.index.json para ficar abaixo de 150 ms.
  const picked = resolveForPath(await loadAll(root), path).filter((m) => m.meta.anchors.length > 0);

  const lines: string[] = [];
  let used = 0;
  for (const m of picked.slice(0, MAX_MEMORIES)) {
    const line = `- [${m.meta.type}] ${m.body.replace(/\s+/g, " ")}`;
    if (used + approxTokens(line) > MAX_TOKENS) break;
    lines.push(line);
    used += approxTokens(line);
  }
  if (lines.length === 0) return "";
  // TODO: registrar injeção para a métrica de uso.
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      additionalContext: `Memórias do projeto para ${path}:\n${lines.join("\n")}`,
    },
  });
}
