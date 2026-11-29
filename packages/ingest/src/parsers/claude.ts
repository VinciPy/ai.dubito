import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import type { Event, Session } from "../events.js";

type Block =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; is_error?: boolean };

interface Line {
  type?: string;
  sessionId?: string;
  cwd?: string;
  isMeta?: boolean;
  message?: { role?: string; content?: string | Block[] };
}

/** Lê um transcript `~/.claude/projects/<proj>/<session>.jsonl`. Linhas desconhecidas são ignoradas. */
export function parseClaudeJsonl(text: string, file = "session.jsonl"): Session {
  const events: Event[] = [];
  let id = basename(file, ".jsonl");
  let cwd: string | undefined;
  let turn = 0;

  text.split("\n").forEach((raw, i) => {
    if (!raw.trim()) return;
    let l: Line;
    try {
      l = JSON.parse(raw);
    } catch {
      return;
    }
    id = l.sessionId ?? id;
    cwd = l.cwd ?? cwd;
    const line = i + 1;
    const role = l.message?.role;
    const content = l.message?.content;
    if (!role || content === undefined || l.isMeta) return;
    const blocks: Block[] = typeof content === "string" ? [{ type: "text", text: content }] : content;

    for (const b of blocks) {
      if (b.type === "text" && b.text.trim()) {
        if (role === "user") turn++;
        events.push({ kind: role === "user" ? "user_msg" : "assistant_msg", turn, line, text: b.text });
      } else if (b.type === "tool_use") {
        const path = (b.input.file_path ?? b.input.notebook_path) as string | undefined;
        const command = b.input.command as string | undefined;
        events.push({ kind: "tool_call", turn, line, tool: b.name, path, command, id: b.id });
      } else if (b.type === "tool_result") {
        events.push({ kind: "tool_result", turn, line, ok: !b.is_error, id: b.tool_use_id });
      }
    }
  });
  return { harness: "claude", id, cwd, events };
}

export async function readClaudeSession(file: string): Promise<Session> {
  return parseClaudeJsonl(await readFile(file, "utf8"), file);
}
