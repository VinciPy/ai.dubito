/**
 * Harness de replay (Fase 3).
 * 1. Seleciona commits com correção ou revert.
 * 2. Checkout do pai, reconstrói o prompt original.
 * 3. Roda o agente sem camada e com .memory/ filtrada por created < data do commit (sem vazar o futuro).
 * 4. Julga se a primeira ação repete o erro: check determinístico, depois juiz LLM + amostra humana.
 * 5. Reporta taxa de repetição por braço com IC e teste exato de Fisher.
 */
export interface ReplayCase {
  repo: string;
  commit: string;
  prompt: string;
  /** Mesmo check da memória, quando existir: julgamento determinístico. */
  judgeCheck?: string;
}

export interface ArmResult {
  arm: "baseline" | "memory";
  repeated: boolean;
  turnsToFirstCorrect?: number;
}
