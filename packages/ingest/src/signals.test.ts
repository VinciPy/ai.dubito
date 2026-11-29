import { describe, expect, it } from "vitest";
import { parseClaudeJsonl } from "./parsers/claude.js";
import { detectSignals } from "./signals.js";

const line = (o: unknown) => JSON.stringify(o);
const jsonl = [
  line({ sessionId: "s1", message: { role: "user", content: "adiciona o total na fatura" } }),
  line({ message: { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "Edit", input: { file_path: "src/billing/charge.ts" } }] } }),
  line({ message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1" }] } }),
  line({ message: { role: "user", content: "não usa number pra dinheiro, usa Money" } }),
].join("\n");

describe("detectSignals", () => {
  it("detecta correção logo após edição, com path e linha", () => {
    const sigs = detectSignals(parseClaudeJsonl(jsonl));
    expect(sigs).toContainEqual(expect.objectContaining({ kind: "correction", path: "src/billing/charge.ts", line: 4 }));
  });
});
