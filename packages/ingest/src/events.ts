/** Formato normalizado, independente de harness. */
export type Event =
  | { kind: "user_msg"; turn: number; line: number; text: string }
  | { kind: "assistant_msg"; turn: number; line: number; text: string }
  | { kind: "tool_call"; turn: number; line: number; tool: string; path?: string; command?: string; id?: string }
  | { kind: "tool_result"; turn: number; line: number; ok: boolean; id?: string };

export interface Session {
  harness: "claude" | "codex";
  id: string;
  cwd?: string;
  events: Event[];
}
