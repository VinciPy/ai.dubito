import type { Session } from "./events.js";
import type { Signal } from "./signals.js";

/** Janela de ~6 turnos em volta do sinal: o que vai para o LLM (nunca o transcript inteiro). */
export function windowFor(s: Session, sig: Signal, turns = 3) {
  return s.events.filter((e) => e.turn >= sig.turn - turns && e.turn <= sig.turn + turns);
}

// Fase 2: chamada ao LLM com schema fixo → candidata { type, text, why, anchors, checks }.
// Redaction de segredos e paths absolutos acontece antes desta etapa.
