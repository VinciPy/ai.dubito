import { z } from "zod";
import { CheckKind, MemoryType, redact } from "@ai-memory/core";
import type { Event, Session } from "./events.js";
import type { Signal } from "./signals.js";

/** Janela de ~6 turnos em volta do sinal: o que vai para o LLM (nunca o transcript inteiro). */
export function windowFor(s: Session, sig: Signal, turns = 3) {
  return s.events.filter((e) => e.turn >= sig.turn - turns && e.turn <= sig.turn + turns);
}

// ---------- schema de saída fixo ----------

export const Distilled = z.object({
  /** `false` quando o trecho não ensina nada durável (ruído do detector). */
  keep: z.boolean(),
  type: MemoryType.optional(),
  text: z.string().max(600).optional(),
  why: z.string().max(400).optional(),
  anchors: z
    .array(z.union([z.object({ path: z.string(), symbol: z.string().optional() }), z.object({ glob: z.string() })]))
    .max(5)
    .default([]),
  checks: z
    .array(z.object({ kind: CheckKind.exclude(["command", "data"]), target: z.string(), expect: z.unknown().optional() }))
    .max(3)
    .default([]),
});
export type Distilled = z.infer<typeof Distilled>;

// ---------- prompt ----------

const MAX_EVENT_CHARS = 600;

function renderEvent(e: Event): string {
  const clip = (t: string) => (t.length > MAX_EVENT_CHARS ? t.slice(0, MAX_EVENT_CHARS) + " […]" : t);
  switch (e.kind) {
    case "user_msg":
      return `[L${e.line}] USER: ${clip(e.text)}`;
    case "assistant_msg":
      return `[L${e.line}] AGENT: ${clip(e.text)}`;
    case "tool_call":
      return `[L${e.line}] TOOL ${e.tool}${e.path ? ` path=${e.path}` : ""}${e.command ? ` cmd=${clip(e.command)}` : ""}`;
    case "tool_result":
      return `[L${e.line}] RESULT ${e.ok ? "ok" : "ERROR"}`;
  }
}

/** Janela já com redaction de segredos e paths absolutos (estágio 3 nunca vê o texto cru). */
export function renderWindow(s: Session, sig: Signal, root?: string): string {
  return redact(windowFor(s, sig).map(renderEvent).join("\n"), root);
}

export const SYSTEM_PROMPT = `Você destila memórias duráveis para um agente de código a partir de trechos de sessões.
Recebe um sinal (correção do usuário, desfazer, loop de erro) e a janela de turnos em volta.
Responda SOMENTE com um objeto JSON, sem markdown, no formato:
{"keep": boolean, "type": "convention"|"decision"|"gotcha"|"procedure"|"env-fact", "text": string, "why": string,
 "anchors": [{"path": string, "symbol"?: string} | {"glob": string}],
 "checks": [{"kind": "path-exists"|"json-path"|"grep"|"symbol-exists", "target": string, "expect"?: any}]}
Regras:
- keep=false se o trecho não traz um fato reutilizável em sessões futuras (pedido pontual, mudança de ideia, conversa).
- text: uma regra curta e imperativa, no idioma do usuário, que valha fora desta sessão. Sem citar a sessão.
- why: o motivo, em uma frase.
- anchors: só paths relativos ao repositório que aparecem no trecho; use glob quando a regra vale para uma pasta.
- checks: só quando dá para verificar deterministicamente. grep usa "glob:::regex" e expect "absent"|"present";
  json-path usa "arquivo#caminho.ponto".
- Nunca inclua segredos, tokens ou paths absolutos.`;

export function buildPrompt(s: Session, sig: Signal, root?: string): string {
  const head = [`sinal: ${sig.kind}`, `linha: L${sig.line}`];
  if (sig.path) head.push(`arquivo: ${redact(sig.path, root)}`);
  return `${head.join("\n")}\n\njanela:\n${renderWindow(s, sig, root)}`;
}

// ---------- provedores ----------

export interface LlmConfig {
  provider: "anthropic" | "ollama";
  model?: string;
  /** Anthropic: padrão https://api.anthropic.com. Ollama: padrão http://localhost:11434. */
  baseUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
}

export type Complete = (system: string, user: string) => Promise<string>;

export const DEFAULT_MODELS: Record<LlmConfig["provider"], string> = {
  anthropic: "claude-haiku-5-5",
  ollama: "llama3.1",
};

export function llmClient(cfg: LlmConfig, fetchFn: typeof fetch = fetch): Complete {
  const model = cfg.model ?? DEFAULT_MODELS[cfg.provider];
  const timeout = cfg.timeoutMs ?? 60_000;

  if (cfg.provider === "anthropic") {
    const key = cfg.apiKey ?? process.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error("ANTHROPIC_API_KEY não definido");
    const url = `${cfg.baseUrl ?? "https://api.anthropic.com"}/v1/messages`;
    return async (system, user) => {
      const res = await fetchFn(url, {
        method: "POST",
        signal: AbortSignal.timeout(timeout),
        headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model, max_tokens: 1024, system, messages: [{ role: "user", content: user }] }),
      });
      if (!res.ok) throw new Error(`anthropic ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const data = (await res.json()) as { content?: { type: string; text?: string }[] };
      return (data.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
    };
  }

  const url = `${cfg.baseUrl ?? process.env.OLLAMA_HOST ?? "http://localhost:11434"}/api/chat`;
  return async (system, user) => {
    const res = await fetchFn(url, {
      method: "POST",
      signal: AbortSignal.timeout(timeout),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
    if (!res.ok) throw new Error(`ollama ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { message?: { content?: string } };
    return data.message?.content ?? "";
  };
}

/** Lê `AI_MEMORY_LLM=anthropic|ollama[:modelo]`. */
export function llmConfigFromEnv(spec = process.env.AI_MEMORY_LLM): LlmConfig | undefined {
  if (!spec) return undefined;
  const [provider, ...rest] = spec.split(":");
  if (provider !== "anthropic" && provider !== "ollama") throw new Error(`provedor de LLM inválido "${provider}" (anthropic | ollama)`);
  return { provider, model: rest.join(":") || undefined };
}

// ---------- destilação ----------

/** Extrai o primeiro objeto JSON da resposta (tolera cercas de markdown e texto em volta). */
export function parseDistilled(raw: string): Distilled | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const r = Distilled.safeParse(JSON.parse(raw.slice(start, end + 1)));
    if (!r.success) return null;
    if (r.data.keep && (!r.data.type || !r.data.text?.trim())) return null;
    return r.data;
  } catch {
    return null;
  }
}

/** Estágio 3: uma chamada por sinal, com janela redigida e saída validada. `null` = resposta inválida. */
export async function distill(complete: Complete, s: Session, sig: Signal, root?: string): Promise<Distilled | null> {
  const out = parseDistilled(await complete(SYSTEM_PROMPT, buildPrompt(s, sig, root)));
  if (!out) return null;
  // Defesa em profundidade: o modelo também passa por redaction.
  return {
    ...out,
    text: out.text && redact(out.text, root),
    why: out.why && redact(out.why, root),
    anchors: out.anchors.filter((a) => !("path" in a) || !a.path.startsWith("/")),
  };
}
