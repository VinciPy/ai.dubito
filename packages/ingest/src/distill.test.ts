import { describe, expect, it } from "vitest";
import { buildPrompt, distill, llmClient, llmConfigFromEnv, parseDistilled } from "./distill.js";
import type { Session } from "./events.js";
import type { Signal } from "./signals.js";

const root = "/home/u/repo";
const s: Session = {
  harness: "claude",
  id: "abc123",
  events: [
    { kind: "user_msg", turn: 1, line: 1, text: "adiciona o valor" },
    { kind: "tool_call", turn: 1, line: 2, tool: "Edit", path: `${root}/src/billing/charge.ts`, id: "t1" },
    { kind: "user_msg", turn: 2, line: 3, text: "não usa number pra dinheiro, usa Money. key sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAA" },
    { kind: "user_msg", turn: 9, line: 20, text: "fora da janela" },
  ],
};
const sig: Signal = { kind: "correction", session: "abc123", line: 3, turn: 2, path: `${root}/src/billing/charge.ts` };

describe("distill", () => {
  it("prompt só tem a janela, sem paths absolutos", () => {
    const p = buildPrompt(s, sig, root);
    expect(p).toContain("src/billing/charge.ts");
    expect(p).not.toContain("/home/u");
    expect(p).not.toContain("fora da janela");
  });

  it("valida a saída e tolera texto em volta", () => {
    expect(parseDistilled('```json\n{"keep":false}\n```')).toEqual({ keep: false, anchors: [], checks: [] });
    expect(parseDistilled('{"keep":true}')).toBeNull();
    expect(parseDistilled("nada")).toBeNull();
    expect(parseDistilled('{"keep":true,"type":"x","text":"a"}')).toBeNull();
  });

  it("gera candidata e descarta âncora absoluta", async () => {
    const out = await distill(
      async () =>
        JSON.stringify({
          keep: true,
          type: "convention",
          text: "Use Money para valores monetários",
          why: "evita erro de arredondamento",
          anchors: [{ glob: "src/billing/**" }, { path: "/etc/passwd" }],
          checks: [{ kind: "grep", target: "src/billing/**:::\\s*number\\b", expect: "absent" }],
        }),
      s,
      sig,
      root,
    );
    expect(out?.type).toBe("convention");
    expect(out?.anchors).toEqual([{ glob: "src/billing/**" }]);
    expect(out?.checks).toHaveLength(1);
  });

  it("cliente ollama e anthropic montam a requisição", async () => {
    const calls: { url: string; body: any; headers: any }[] = [];
    const fake = (async (url: string, init: any) => {
      calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
      const json = url.includes("ollama") || url.includes("11434")
        ? { message: { content: '{"keep":false}' } }
        : { content: [{ type: "text", text: '{"keep":false}' }] };
      return new Response(JSON.stringify(json));
    }) as typeof fetch;
    expect(await llmClient({ provider: "ollama", baseUrl: "http://localhost:11434" }, fake)("sys", "u")).toBe('{"keep":false}');
    expect(await llmClient({ provider: "anthropic", apiKey: "k", model: "m" }, fake)("sys", "u")).toBe('{"keep":false}');
    expect(calls[0]!.body.format).toBe("json");
    expect(calls[1]!.body).toMatchObject({ model: "m", system: "sys" });
    expect(calls[1]!.headers["x-api-key"]).toBe("k");
  });

  it("lê a config do ambiente", () => {
    expect(llmConfigFromEnv("ollama:qwen2.5:7b")).toEqual({ provider: "ollama", model: "qwen2.5:7b" });
    expect(llmConfigFromEnv(undefined)).toBeUndefined();
    expect(() => llmConfigFromEnv("gpt")).toThrow();
  });
});
