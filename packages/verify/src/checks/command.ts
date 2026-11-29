import type { Verifier } from "../types.js";

// Opt-in (--allow-commands), com timeout e sandbox. Fora do MVP.
export const command: Verifier = async () => ({ outcome: "unknown", reason: "command: desabilitado" });
