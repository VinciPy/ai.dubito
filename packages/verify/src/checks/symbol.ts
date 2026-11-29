import type { Verifier } from "../types.js";

// Fase 2: tree-sitter (TS/JS, Python). Até lá, devolve unknown para a cascata seguir.
export const symbolExists: Verifier = async () => ({ outcome: "unknown", reason: "symbol-exists: não implementado" });
export const symbolSignature: Verifier = async () => ({ outcome: "unknown", reason: "symbol-signature: não implementado" });
