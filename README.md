<div align="center">

# dubito

*De omnibus dubitandum est.*<br>
<sub>Deve-se duvidar de tudo. (Descartes)</sub>

**Memória verificável para agentes de código**

Memórias em markdown, versionadas no próprio repo, que sabem dizer *quando* e *por que* deixaram de ser verdade.

[![Node](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![pnpm](https://img.shields.io/badge/pnpm-9-F69220?logo=pnpm&logoColor=white)](https://pnpm.io)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vitest](https://img.shields.io/badge/tested%20with-vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev)
![Status](https://img.shields.io/badge/status-Fase%202-orange)

[Por quê](#por-quê) · [Como funciona](#como-funciona) · [Formato](#formato-de-uma-memória) · [CLI](#cli) · [Arquitetura](#arquitetura) · [Desenvolvimento](#desenvolvimento)

<img src="docs/demo.gif" alt="Demo: dubito add, verify e verify --fix" width="760">

</div>

---

## Por quê

Agentes como **Claude Code** e **Codex** esquecem tudo entre sessões — e quando lembram, a memória
costuma estar desatualizada sem ninguém perceber. O `dubito` resolve isso com duas ideias:

<table>
<tr>
<td width="50%" valign="top">

### Verificação de verdade, não só de frescor

Cada memória declara **checks determinísticos** (`json-path`, `grep`, `path-exists`, `data`…).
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
   Memórias empíricas ("esse teste é instável") usam o check `data`, que roda SQL sobre um CSV/JSON/Parquet/JUnit versionado.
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

### Verificadores

| `kind` | Verifica | Status |
| --- | --- | --- |
| `path-exists` | arquivo/pasta existe | ✅ |
| `json-path` | valor em JSON (`package.json#scripts.test`) | ✅ |
| `grep` | padrão presente/ausente num glob | ✅ |
| `command` | comando sai com o código esperado | 🚧 desabilitado, devolve `unknown` |
| `data` | consulta SQL sobre dado versionado, com `min_n` e histerese ([proposta](docs/proposta-check-data.md)) | ✅ |
| `symbol-exists` / `symbol-signature` | símbolo (`arquivo#nome` ou `arquivo#Classe.metodo`) e assinatura via tree-sitter, em TS/JS e Python | ✅ |

O frescor não é um check: cada `anchors[].hash` guarda o hash do código ancorado, e o `verify` só roda os checks quando ele muda. Numa âncora com `symbol`, o hash cobre só a declaração do símbolo, então mexer em outra função do arquivo não dispara nada.

## CLI

```bash
dubito init                  # cria .memory/ e instala hooks
dubito ingest --since 7d     # extrai memórias de transcripts e git (--llm, --dry-run)
dubito add gotcha --text "…" --anchor src/x.ts --check grep:"src/**:::\s*number\b=absent"
dubito verify --base main    # verifica só o que o diff tocou (exit 1 se houver stale)
dubito verify --llm --fix    # julga os suspect com LLM e grava status/hashes
dubito compile --budget 1500 # injeta o bloco em CLAUDE.md e AGENTS.md
dubito index                 # gera .memory/.index.json para o hook
dubito-hook                  # hook pre-edit em Rust (stdin = JSON do harness)
dubito promote <id>          # move de local para team
dubito gc --write            # funde memórias irmãs (sem --write, só mostra o diff)
dubito stats                 # métricas de uso e verificação
```

> [!TIP]
> `dubito verify --base origin/main` no CI garante que nenhum PR deixa memória falsa para trás.

## Arquitetura

Monorepo pnpm com cinco pacotes:

| Pacote | Responsabilidade |
| --- | --- |
| [`packages/core`](packages/core) | schema (zod), store `.memory/`, relações e precedência, compile do bloco |
| [`packages/verify`](packages/verify) | verificadores + cascata hash → checks → (LLM) |
| [`packages/ingest`](packages/ingest) | parsers de transcript, detecção de sinais, destilação |
| [`packages/cli`](packages/cli) | `dubito` (verify, compile, index, …) |
| [`crates/hook`](crates/hook) | `dubito-hook`: hook pre-edit em Rust, lê só o índice |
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
cargo build --release   # target/release/dubito-hook
```

## Status

Projeto na **Fase 2** do [roadmap](docs/design.md#repositório-roadmap-e-riscos).

| Fase | Entrega | Status |
| --- | --- | --- |
| 0 | parser do Claude Code, detector de sinais | ✅ |
| 1 | `core`, `verify` (`path-exists`, `anchor-hash`, `json-path`, `grep`), `compile`, `init`, CLI completa | ✅ |
| 2 | destilação com LLM (Anthropic/Ollama, com fallback heurístico) | ✅ |
| 2 | parser do Codex | ⏳ |
| 2 | hook pre-edit em Rust | ✅ |
| 2 | check `data` + adaptador JUnit, `verify --llm` e `--fix` | ✅ |
| 2 | `symbol-*` com tree-sitter (TS/JS, Python) | ✅ |
| 2 | `verify` no CI (workflow a fazer) | ⏳ |
| 2 | uso do hook no `stats` | ⏳ |
| 3 | harness de replay (`packages/eval`), números no README, dream via PR, MCP de busca | ⏳ |
| 4 | sugestão de gates determinísticos a partir de memórias reincidentes | 💡 |
