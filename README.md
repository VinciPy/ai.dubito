# ai.memory

Memória **verificável** para agentes de código (Claude Code e Codex), guardada como markdown dentro do repo.

O projeto se diferencia em dois pontos:

1. **Verificação de verdade, não só de frescor.** Cada memória declara checks determinísticos
   (`json-path`, `grep`, `path-exists`, `symbol-signature`…). Quando o código ancorado muda, a CLI diz
   *por que* a memória ficou falsa (`package.json#scripts.test não existe mais`), e não só que "o arquivo mudou".
2. **Mineração de transcripts.** Lê os transcripts que o harness já grava e extrai correções do usuário,
   reverts e loops de erro como memórias candidatas com evidência (`claude:<sessão>/L<linha>`).

> Status: esqueleto (Fase 0/1). Design doc: [docs/design.md](docs/design.md).

## Layout

| Pacote | Responsabilidade |
| --- | --- |
| `packages/core` | schema (zod), store `.memory/`, relações e precedência, compile do bloco |
| `packages/verify` | verificadores + cascata hash → checks → (LLM) |
| `packages/ingest` | parsers de transcript, detecção de sinais, destilação |
| `packages/cli` | `ai-memory` (verify, compile, hook pre-edit, …) |
| `packages/eval` | harness de replay e métricas |

## Desenvolvimento

```bash
corepack enable
pnpm install
pnpm test
```
