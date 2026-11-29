import type { Event, Session } from "./events.js";

export type SignalKind = "correction" | "self-undo" | "error-loop";

export interface Signal {
  kind: SignalKind;
  session: string;
  /** Linha do transcript que vira evidência (`claude:<id>/L<line>`). */
  line: number;
  turn: number;
  path?: string;
  text?: string;
}

const EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit", "apply_patch"]);

// PT + EN. Heurística de alta revocação; a precisão é medida na Fase 0.
const CORRECTION =
  /\b(n[ãa]o(?! sei)|errado|na verdade|em vez de|ao inv[ée]s de|sempre|nunca|para de|pare de|desfaz|volta|no,|wrong|actually|instead( of)?|always|never|don'?t|stop|revert|undo)\b/i;

export function detectSignals(s: Session, opts = { undoWindow: 3 }): Signal[] {
  const out: Signal[] = [];
  const ev = s.events;
  let lastEdit: Extract<Event, { kind: "tool_call" }> | undefined;

  for (let i = 0; i < ev.length; i++) {
    const e = ev[i]!;

    if (e.kind === "tool_call" && EDIT_TOOLS.has(e.tool)) {
      // Desfazer: nova edição no mesmo arquivo logo depois de uma correção é tratada pelo dedup;
      // aqui marcamos edições repetidas no mesmo path dentro da janela sem msg do usuário entre elas.
      if (lastEdit?.path && lastEdit.path === e.path && e.turn === lastEdit.turn && i - ev.indexOf(lastEdit) <= opts.undoWindow * 2)
        out.push({ kind: "self-undo", session: s.id, line: e.line, turn: e.turn, path: e.path });
      lastEdit = e;
    }

    if (e.kind === "user_msg" && lastEdit && e.turn === lastEdit.turn + 1 && CORRECTION.test(e.text)) {
      out.push({ kind: "correction", session: s.id, line: e.line, turn: e.turn, path: lastEdit.path, text: e.text });
    }
  }

  // Loop de erro: mesmo comando falha 2+ vezes.
  const fails = new Map<string, number>();
  const byId = new Map(ev.filter((e) => e.kind === "tool_call").map((e) => [e.id, e] as const));
  for (const e of ev) {
    if (e.kind !== "tool_result" || e.ok) continue;
    const call = byId.get(e.id);
    if (call?.kind !== "tool_call" || !call.command) continue;
    const key = call.command.split(/\s+/).slice(0, 2).join(" ");
    const n = (fails.get(key) ?? 0) + 1;
    fails.set(key, n);
    if (n === 2) out.push({ kind: "error-loop", session: s.id, line: call.line, turn: call.turn, text: call.command });
  }
  return out;
}
