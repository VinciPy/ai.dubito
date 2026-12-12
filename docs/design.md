# dubito — Design Doc

Nov 28, 2026 · @Vinicius

## Resumo e posicionamento

dubito é uma camada de memória open source para agentes de código (Claude Code e Codex) que guarda memórias como markdown dentro do repo. A infraestrutura (store, bloco compilado, hooks) é deliberadamente simples. A profundidade técnica fica em dois pontos que nenhum projeto analisado cobre:

1. **Verificação de verdade, não só de frescor.** Os concorrentes detectam que "o código ancorado mudou". O dubito checa se o fato ainda é verdadeiro, com verificadores determinísticos por tipo de fato (o script existe no `package.json`? a função ainda tem essa assinatura?) numa cascata do mais barato ao LLM.
2. **Mineração de transcripts e correções.** Os harnesses já gravam transcripts em disco, mas ninguém os lê. O dubito extrai correções do usuário, reverts e tentativas que falharam, e cada memória sai com evidência apontando para a linha do transcript e o commit.

Objetivo pessoal: um projeto com profundidade técnica real e números medidos em repos reais, sem pretensão de revolucionar a área.

## Estado da arte

Todos os concorrentes checam frescor e nenhum checa verdade. Só o memory-lab parte de correções, e nenhum minera transcripts. Dados lidos dos READMEs e docs em 2026-11-28.

| Projeto | Maturidade | Store | Âncora | Staleness | Checa verdade? | Ingestão | Saídas |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [agentlore](https://github.com/Rudra5417/agentlore) | v0.9.1, 0 ⭐, Python | `.memory/` md commitado | path/glob + fingerprint de conteúdo | hash do conteúdo, gate de CI | Não (admite) | CLI manual/agente | bloco no AGENTS.md |
| [projectmem](https://github.com/riponcm/projectmem) | v0.3.7, 884 ⭐, Python | `.projectmem/`, parte commitada | path, `file:linha` | git history do arquivo | Não | CLI, MCP, commits/reverts, backfill do git | MCP (19 tools), CLAUDE.md, hook de edição |
| [anchored-memory](https://github.com/HT0710/anchored-memory) | experimental, 0 ⭐, Python | local, gitignored | path, `file::símbolo` (só Python) | mudança de código | Não (admite) | agente + hook PostToolUse | hook PreToolUse |
| [memory-lab](https://github.com/yaodiff/memory-lab) | ensaios + bench, 1 ⭐ | não informado | proveniência por frase | resfriamento por idade/uso | Não | correções humanas | busca |
| [Copilot Memory](https://docs.github.com/en/copilot/concepts/agents/copilot-memory) | produto GitHub | servidor GitHub | "citações" (sem detalhe) | o modelo julga, expira em 90 dias | Julgamento, sem garantia | agente durante o trabalho, PRs fechados | contexto interno |
| **dubito** | — | `.memory/` md: time commitado, pessoal local | path + símbolo + hash de conteúdo | hash → verificadores → LLM | **Sim, por tipo de fato** | **transcripts** + git + CI + reverts | bloco, `.claude/rules`, skills, hooks |

Lições aproveitadas: hash de conteúdo em vez de SHA (squash e rebase reescrevem histórico, agentlore); `supersedes` em vez de apagar (agentlore, projectmem); replay cortado antes da correção (memory-lab); rejeitar segredos na escrita (Copilot).

## Escopo do MVP

O MVP é uma CLI em TypeScript (`npx dubito`) que cobre Claude Code e Codex, com os verificadores e o extrator como núcleo.

**Dentro:**

- `.memory/` com schema validado (zod), time em `.memory/team/` (commitado) e pessoal em `.memory/local/` (gitignored).
- Verificadores determinísticos: 6 tipos iniciais (seção Verificadores) e cascata com LLM opcional.
- Extrator de transcripts do Claude Code (`~/.claude/projects/*/*.jsonl`); Codex na sequência.
- Sinais de git: reverts e commits do tipo "fix" logo após uma sessão do agente.
- Saídas: bloco gerenciado no CLAUDE.md/AGENTS.md e hook PreToolUse que injeta memórias por path.
- `dubito verify` para rodar em pre-commit e CI.
- Harness de replay em 2 ou 3 repos reais.

**Fora do MVP (não-objetivos):**

- Servidor MCP (vem depois, só para busca).
- Dream/consolidação automática via PR (Fase 3).
- Embeddings e busca vetorial: path + tags bastam no começo.
- Outros harnesses (Cursor, Gemini CLI, Copilot).
- Símbolos fora de TS/JS e Python.

## Schema da memória

Cada memória é um arquivo `.memory/<escopo>/<tipo>/<slug>.md` com frontmatter YAML. O corpo em markdown é o que o agente lê; o frontmatter é o que a CLI verifica.

```yaml
---
id: billing-use-money-type          # slug estável
type: gotcha                         # convention | decision | gotcha | procedure | env-fact
scope: team                          # team | local
status: active                       # active | suspect | stale | superseded
confidence: 0.8                      # 0..1, sobe com confirmações, cai com falhas
anchors:
  - path: src/billing/charge.ts
    symbol: charge                   # opcional (TS/JS, Python)
    hash: sha256:9f2c...             # hash normalizado do trecho ancorado
  - glob: src/billing/**             # âncora de gatilho (hook), sem hash
checks:                              # verificadores de verdade
  - kind: symbol-signature
    target: src/billing/charge.ts#charge
    expect: "(amount: Money, customer: CustomerId) => Promise<Receipt>"
evidence:
  - source: transcript
    ref: claude:9b1e.../L412         # sessão + linha
    quote: "não usa number pra dinheiro, usa Money"
  - source: git
    ref: revert:4a7c21e
created: 2026-11-28
verified: { at: 2026-11-28, commit: 4a7c21e, by: deterministic }
supersedes: []
overrides: []                        # exceção: vale no escopo desta e esconde a outra
related: []                          # só informativo
tags: [billing, money]
---
Valores monetários usam o tipo `Money`, nunca `number`. **Por quê:** arredondamento
de float causou diferença de centavos na fatura (revert 4a7c21e).
```

Regras de validação:

- `decision` exige um parágrafo "Por quê" no corpo; `gotcha` exige ao menos uma evidência.
- Memória `team` sem nenhum `check` nem `anchor` com hash é aceita, mas o compilador a ranqueia abaixo das verificáveis.
- O hash cobre o trecho do símbolo (ou o arquivo inteiro sem símbolo), normalizado sem espaços em branco e comentários. Assim squash e rebase não invalidam nada.
- Segredos detectados na escrita (regex + entropia) fazem a gravação falhar.

## Relações entre memórias

Memórias se relacionam por três campos do frontmatter e por uma regra fixa de precedência, e o agente nunca recebe duas instruções ativas em conflito.

| Campo | Significado | Efeito |
| --- | --- | --- |
| `supersedes: [id]` | substitui a outra por completo | a outra vira `superseded` |
| `overrides: [id]` | exceção declarada, válida só no escopo desta | dentro do escopo, a outra não é injetada; fora dele, segue valendo |
| `related: [id]` | assunto em comum | só informativo, sem efeito no compile ou no hook |

**Precedência.** Quando duas memórias ativas se aplicam ao mesmo path, vence a de âncora mais específica: símbolo > path > glob > global. No empate, `team` vence `local`; persistindo o empate, vence a verificada mais recentemente. O hook e o `compile` aplicam essa ordem.

**Conflito na escrita.** Toda candidata, do extrator ou do `add`, é comparada com as memórias de âncora sobreposta (mesmo símbolo, path ou glob que se cruza). A detecção é heurística (marcadores de negação, valores diferentes para a mesma chave), com LLM opcional.

- Candidata mais específica que a memória que contradiz: entra com `overrides` apontando para ela. Assim "vitest em `packages/web/**`" vira exceção à regra global "testes com jest", e não erro.
- Mesmo escopo: entra como `suspect` e sai no relatório para um humano decidir qual fica.

**Fusão.** O `dubito gc` junta memórias do mesmo tipo com âncoras irmãs e texto parecido numa só, com glob mais amplo e as evidências somadas; a nova lista as antigas em `supersedes`. Sai como diff para PR e é uma versão mínima do dream da Fase 3.

## Verificadores

Um verificador responde "este fato ainda é verdadeiro?" sem LLM, em milissegundos. Cada um devolve `pass`, `fail` ou `unknown`; só o `unknown` sobe para o próximo nível da cascata.

| Verificador | Pergunta | Implementação | Custo |
| --- | --- | --- | --- |
| `path-exists` | O arquivo ou glob ainda existe? | `fs.stat` / fast-glob | \~1 ms |
| `anchor-hash` | O trecho ancorado mudou? | hash normalizado do símbolo ou arquivo | \~5 ms |
| `json-path` | `package.json#scripts.test` existe? Vale X? | parse JSON/YAML/TOML + caminho | \~2 ms |
| `symbol-exists` | A função/classe ainda existe? | tree-sitter (TS/JS, Python) | \~20 ms |
| `symbol-signature` | A assinatura é a esperada? | tree-sitter, compara parâmetros e retorno normalizados | \~20 ms |
| `grep` | O padrão (não) aparece em tal glob? | ripgrep | \~50 ms |
| `command` (opt-in) | `pnpm lint --help` sai com 0? | subprocess com timeout e sandbox | 100 ms+ |
| `data` (protótipo) | A afirmação empírica ainda vale nos dados? ("teste X é instável") | SQL (DuckDB) sobre arquivo versionado, com `min_n` e histerese. Ver [proposta-check-data.md](proposta-check-data.md) | \~50–200 ms |

**Algoritmo em cascata, a cada commit ou PR:**

1. **Seleção:** a partir do diff (`git diff --name-only base..HEAD`), pega as memórias com âncora ou check em paths tocados. Sem diff (CI noturno), pega todas.
2. **Frescor:** recalcula `anchor-hash`. Se nada mudou e os checks passaram antes, a memória segue `active`, sem custo.
3. **Verdade:** com hash diferente, roda os `checks` declarados. Todos `pass` → atualiza o hash e `verified`, segue `active`. Algum `fail` → `stale`, com o motivo.
4. **Sem checks decisórios:** se a memória não tem checks ou todos deram `unknown`, ela vira `suspect`.
5. **LLM (opcional, `--llm`):** recebe a memória, o diff do trecho ancorado e o código atual, e responde `still-true | false | rewrite` com uma proposta de texto. Nunca grava direto: gera um patch.
6. **Saída:** relatório no terminal/CI e, em `--fix`, um diff em `.memory/` para entrar no PR.

O caso `fail` é o mais valioso: é um alarme com motivo concreto ("`scripts.test` não existe mais"), e não um genérico "arquivo mudou". A métrica principal desta seção é a taxa de falso alarme de `suspect` comparada a `fail`.

## Extração de transcripts

O extrator transforma sessões já gravadas em memórias candidatas com evidência. Ele roda em quatro estágios, e o LLM só entra no terceiro, sobre trechos já filtrados.

1. **Parse:** lê o JSONL do Claude Code (e, depois, o rollout do Codex) e normaliza tudo em eventos: `user_msg`, `assistant_msg`, `tool_call(Edit|Write|Bash, path)`, `tool_result(ok|error)`.
2. **Detecção de sinais (heurística, sem LLM):**
   - *Correção explícita:* mensagem do usuário logo após uma edição do agente com marcadores de negação ou instrução ("não", "errado", "na verdade", "use X em vez de Y", "sempre", "nunca", em PT e EN).
   - *Desfazer:* o agente reverte a própria edição no mesmo arquivo em até N turnos.
   - *Loop de erro:* o mesmo comando falha 2 ou mais vezes e depois passa com outra forma (vira um `env-fact` ou `procedure`).
   - *Sinal do git:* um `git revert` ou commit `fix:` que toca arquivos editados na sessão, em até 48 h.
3. **Destilação (LLM):** para cada sinal, uma janela de cerca de 6 turnos vai para o modelo com um schema de saída fixo (tipo, texto, por quê, âncoras sugeridas, checks sugeridos). Nada de transcript inteiro.
4. **Dedup e gravação:** a candidata é comparada com as memórias existentes (mesma âncora + similaridade lexical). Se repete, incrementa a confiança e acrescenta evidência. Se é nova, entra em `.memory/local/` com `status: active` e `confidence` baixa. Antes de gravar, a candidata passa pela detecção de conflito (seção Relações entre memórias).

**Promoção para o time:** uma memória local vira candidata a `team` quando aparece em 2 sessões diferentes ou tem evidência de git. `dubito promote` abre um diff para PR, e um humano sempre revisa.

**Avaliação do extrator (Fase 0):** rotular à mão cerca de 200 sinais tirados dos seus próprios transcripts e medir precisão e recall do estágio 2 e a utilidade do estágio 3. Meta para seguir em frente: precisão de pelo menos 0,7 no estágio 2.

**Privacidade:** redaction de segredos e paths absolutos antes do estágio 3. O LLM pode ser local (Ollama) ou via API, por configuração.

## Saídas e contrato da CLI

As saídas usam os canais nativos dos harnesses; o hook chama um binário direto, porque um hook shell não chama MCP.

**Bloco compilado.** `dubito compile` reescreve só o trecho entre `<!-- dubito:start -->` e `<!-- dubito:end -->` no CLAUDE.md e no AGENTS.md. O orçamento é rígido (padrão: 1.500 tokens), e as memórias são ordenadas por `score = confiança × verificada × log(1 + usos) × recência`. Entram só `convention`, `decision` e `env-fact` globais; o que tem âncora de path fica para o hook. Memórias `stale` e `suspect` nunca entram.

**Regras por path.** Opcionalmente, gera `.claude/rules/<area>.md` com o frontmatter `paths:` para cada glob com 3 ou mais memórias.

**Hook PreToolUse (Claude Code) e equivalente no Codex:**

```bash
# .claude/settings.json → hooks.PreToolUse, matcher "Edit|Write|MultiEdit"
dubito-hook               # binário Rust (crates/hook), lê o JSON do hook no stdin
```

Contrato: entrada = o JSON do harness (`tool_name`, `tool_input.file_path`). Saída = até 5 memórias ativas cujas âncoras casam com o path, já resolvidas pela precedência (seção Relações entre memórias), em até 400 tokens, como contexto adicional. Latência alvo abaixo de 150 ms. O hook é um binário Rust (`crates/hook/src/hook.rs`) para não pagar a inicialização do Node a cada edição. Ele só lê `.memory/.index.json` (gitignored), gerado pelo TS em `dubito index`, `verify` e `compile`, com a linha e os tokens de cada memória já calculados. Sem índice, ou com `version` diferente, o hook não injeta nada. Cada injeção é registrada para a métrica de uso.

**Comandos da CLI:**

| Comando | O que faz |
| --- | --- |
| `dubito init` | cria `.memory/`, `.gitignore` e instala hooks (Claude Code, Codex, git) |
| `dubito ingest [--since 7d]` | roda o extrator sobre transcripts e git |
| `dubito add <tipo>` | cria uma memória manualmente, com âncora e hash automáticos |
| `dubito verify [--base <ref>] [--llm] [--fix]` | cascata de verificação; sai com 1 se houver `stale` (CI) |
| `dubito compile` | atualiza o bloco e as regras |
| `dubito promote <id>` | move de local para team e prepara o diff |
| `dubito index` | gera `.memory/.index.json` para o hook |
| `dubito-hook` | entrada do hook (binário Rust) |
| `dubito stats` | métricas de uso e de verificação |

## Métricas e replay

Os números do README vêm de 2 ou 3 repos reais seus, medidos desde o primeiro dia. Cada métrica tem uma fonte automatizada.

| Métrica | Definição | Fonte |
| --- | --- | --- |
| Erros repetidos | mesma correção (mesma âncora, texto similar) em 2 ou mais sessões | extrator, estágio 4 |
| Correções por sessão | sinais de correção / sessões | extrator, estágio 2 |
| Turnos até a primeira ação correta | turnos até a primeira edição não corrigida | replay |
| Precisão do `fail` | `fail` confirmados por humano / total de `fail` | revisão no PR |
| Falso alarme do `suspect` | `suspect` que eram verdadeiros / total de `suspect` | revisão no PR |
| Uso de memória | injeções do hook seguidas de edição sem correção | log do hook |

**Protocolo de replay (inspirado no Next-step Replay do memory-lab, mas em repos reais):**

1. Do histórico, selecione pontos em que houve correção ou revert (meta: 30 casos ou mais por repo).
2. Faça checkout do commit anterior e reconstrua o prompt original da sessão.
3. Rode o agente em dois braços, sem camada e com `.memory/` no estado daquela data (sem vazar o futuro).
4. Julgue se a primeira ação repete o erro corrigido: primeiro com um verificador determinístico quando der (o mesmo check da memória), depois com um juiz LLM e uma amostra revisada por você.
5. Reporte a taxa de repetição por braço com intervalo de confiança e teste exato de Fisher; publique também os casos negativos.

O cuidado principal é o vazamento: as memórias usadas no replay precisam ter `created` anterior ao commit testado.

## Repositório, roadmap e riscos

**Estrutura (monorepo pnpm, TypeScript, Node 20+):**

```text
dubito/
├─ packages/
│  ├─ core/        # schema (zod), store .memory/, índice, compile
│  ├─ verify/      # verificadores + cascata (tree-sitter, ripgrep)
│  ├─ ingest/      # parsers de transcript (claude, codex), sinais, destilação
│  ├─ cli/         # comandos
│  └─ eval/        # replay harness e métricas
├─ crates/
│  └─ hook/        # dubito-hook (Rust): hook pre-edit, lê só o índice
├─ fixtures/       # transcripts anonimizados + repos de teste
└─ docs/
```

**Roadmap:**

1. **Fase 0, \~1 semana:** parser do JSONL do Claude Code, detector de sinais e 200 sinais rotulados. Gate para seguir: precisão de pelo menos 0,7.
2. **Fase 1, \~3 semanas:** `core` + `verify` com `path-exists`, `anchor-hash`, `json-path` e `grep`; `compile`; `init`; e dogfooding no próprio repo.
3. **Fase 2, \~3 semanas:** `symbol-*` com tree-sitter, hook pre-edit, `verify` no CI, destilação com LLM e parser do Codex.
4. **Fase 3, \~4 semanas:** harness de replay, números no README e, depois, dream via PR e MCP de busca.
5. **Promoção de memória a gate (depois da Fase 3):** detectar memórias que viram regra determinística e sugerir um gate. O dubito só **sugere**; executar e orquestrar gates fica fora do escopo (pode virar projeto separado se o formato pegar).
   - **Heurística de candidata:** memória do tipo regra/proibição (`nunca`, `sempre`, `não`) reforçada ou violada 3x ou mais nos transcripts, com condição verificável mecanicamente (comando, caminho, padrão de texto).
   - **Saída:** sugestão neutra em YAML/JSON (`trigger`, `condition`, `action`, `source_memory`, `evidence`), mais um snippet pronto para hook do Claude Code (`settings.json`) ou `.git/hooks`.
   - **Critério de corte:** se a feature precisa saber o que é uma memória, fica no dubito; se precisa executar ou orquestrar a regra, vai para outro projeto.

**Riscos:**

| Risco | Mitigação |
| --- | --- |
| Extrator com precisão baixa gera lixo versionado | Gate da Fase 0; tudo entra como `local` com confiança baixa |
| Formato do JSONL dos harnesses muda sem aviso | Parsers isolados por versão, com fixtures e testes de contrato |
| Ruído de `suspect` em refactors grandes | Hash por símbolo em vez de arquivo; métrica de falso alarme |
| Bloco do CLAUDE.md incha | Orçamento rígido de tokens e ranking |
| Vazamento de segredos dos transcripts | Redaction antes do LLM e rejeição na escrita |
| Replay caro (tokens) | Amostra pequena e repetida; modelo mais barato nos dois braços |

**Questões em aberto:**

- Quais 2 ou 3 repos reais entram no replay?
- O LLM da destilação é local, via API ou configurável desde o início?
- O nome do pacote no npm (`dubito` pode estar ocupado).
