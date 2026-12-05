<div align="center">

# ai.memory

**Memória verificável para agentes de código**

Memórias em markdown, versionadas no próprio repo, que sabem dizer *quando* e *por que* deixaram de ser verdade.

[![Node](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-9-F69220?logo=pnpm&logoColor=white)](https://pnpm.io)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vitest](https://img.shields.io/badge/tested%20with-vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev)
![Status](https://img.shields.io/badge/status-Fase%200%2F1-orange)

[Por quê](#por-quê) · [Como funciona](#como-funciona) · [Formato](#formato-de-uma-memória) · [CLI](#cli) · [Arquitetura](#arquitetura) · [Desenvolvimento](#desenvolvimento)

</div>

---

## Por quê

Agentes como **Claude Code** e **Codex** esquecem tudo entre sessões — e quando lembram, a memória
costuma estar desatualizada sem ninguém perceber. O `ai.memory` resolve isso com duas ideias:

<table>
<tr>
<td width="50%" valign="top">

### Verificação de verdade, não só de frescor

Cada memória declara **checks determinísticos** (`json-path`, `grep`, `path-exists`, `symbol-signature`…).
Quando o código ancorado muda, a CLI diz *por que* a memória ficou falsa:

```text
stale  test-script  package.json#scripts.test não existe mais
```

…e não só que "o arquivo mudou".

</td>
<td width="50%" valign="top">

### Mineração de transcripts

Lê os transcripts que o harness **já grava** e extrai correções do usuário, reverts e loops de erro
como **memórias candidatas com evidência**:

```text
claude:9b1e/L412  "não usa number pra dinheiro, usa Money"
```

Nada de pedir para o agente "lembrar" manualmente.

</td>
</tr>
</table>

## Como funciona

```mermaid
flowchart LR
    T[Transcripts<br/>Claude · Codex] --> I[ingest<br/>sinais + destilação]
    G[git<br/>reverts] --> I
    I --> M[(.memory/<br/>markdown)]
    M --> V{verify<br/>hash → checks → LLM}
    V -- active --> C[compile]
    V -- stale --> R[revisão / --fix]
    C --> A[CLAUDE.md<br/>AGENTS.md]
    M --> H[hook pre-edit]
```

1. **Ingest** — transcripts e histórico do git viram memórias candidatas.
2. **Store** — tudo vive em `.memory/` como markdown com frontmatter, revisável em PR.
3. **Verify** — cascata barata→cara: hash do código ancorado → checks determinísticos → LLM (opcional).
4. **Compile** — as memórias ativas viram um bloco enxuto (com orçamento de tokens) em `CLAUDE.md` e `AGENTS.md`.
5. **Hook** — antes de uma edição, o agente recebe as memórias relevantes ao arquivo tocado.

## Formato de uma memória

```markdown
---
id: billing-use-money-type
type: gotcha
scope: team
status: active
confidence: 0.8
anchors:
  - path: src/billing/charge.ts
    symbol: charge
  - glob: src/billing/**
checks:
  - kind: grep
    target: "src/billing/**:::\\s*number\\b"
    expect: absent
evidence:
  - source: transcript
    ref: claude:9b1e/L412
    quote: "não usa number pra dinheiro, usa Money"
  - source: git
    ref: revert:4a7c21e
tags: [billing, money]
---
Valores monetários usam o tipo `Money`, nunca `number`. **Por quê:** arredondamento
de float causou diferença de centavos na fatura (revert 4a7c21e).
```

| Campo | Para quê |
| --- | --- |
| `anchors` | Código ao qual a memória se refere — mudou, ela é reverificada |
| `checks` | Asserções determinísticas que provam que ela ainda vale |
| `evidence` | De onde veio (transcript, commit) — rastreável |
| `scope` | `local` (só você) ou `team` (versionada e compartilhada) |
| `supersedes` / `overrides` | Relações e precedência entre memórias |

## CLI

```bash
ai-memory init                  # cria .memory/ e instala hooks
ai-memory ingest --since 7d     # extrai memórias de transcripts e git
ai-memory verify --base main    # verifica só o que o diff tocou (exit 1 se houver stale)
ai-memory compile --budget 1500 # injeta o bloco em CLAUDE.md e AGENTS.md
ai-memory index                 # gera .memory/.index.json para o hook
ai-memory-hook                  # hook pre-edit em Rust (stdin = JSON do harness)
ai-memory promote <id>          # move de local para team
ai-memory gc                    # funde memórias irmãs (diff para PR)
ai-memory stats                 # métricas de uso e verificação
```

> [!TIP]
> `ai-memory verify --base origin/main` no CI garante que nenhum PR deixa memória falsa para trás.

## Arquitetura

Monorepo pnpm com cinco pacotes:

| Pacote | Responsabilidade |
| --- | --- |
| [`packages/core`](packages/core) | schema (zod), store `.memory/`, relações e precedência, compile do bloco |
| [`packages/verify`](packages/verify) | verificadores + cascata hash → checks → (LLM) |
| [`packages/ingest`](packages/ingest) | parsers de transcript, detecção de sinais, destilação |
| [`packages/cli`](packages/cli) | `ai-memory` (verify, compile, index, …) |
| [`crates/hook`](crates/hook) | `ai-memory-hook`: hook pre-edit em Rust, lê só o índice |
| [`packages/eval`](packages/eval) | harness de replay e métricas |

O design completo está em [**docs/design.md**](docs/design.md).

## Desenvolvimento

Requer **Node ≥ 20** e, para o hook, **Rust estável** (cargo).

```bash
corepack enable
pnpm install
pnpm test        # vitest
pnpm typecheck   # tsc -b
pnpm build
cargo test      # crates/hook
cargo build --release   # target/release/ai-memory-hook
```

## Status

> [!NOTE]
> Projeto em fase inicial (**Fase 0/1**): esqueleto dos pacotes, schema, cascata de verificação e
> parsers. Todos os comandos da CLI funcionam; o `ingest` destila candidatas com LLM quando
> configurado (`--llm anthropic|ollama[:modelo]` ou `AI_MEMORY_LLM`), com fallback heurístico, e o
> `stats` ainda não mostra uso do hook.
