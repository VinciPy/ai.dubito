# verify --llm

**Approved**: 2026-12-07 - user: "aprovo o plano assim"

## Problem

Uma memória cujo código ancorado mudou e que não tem check decisivo vira `suspect` e fica assim
para sempre: o `verify` não tem como saber se a regra ainda vale, e só uma pessoa lendo o diff
resolve. Quem paga é o agente, que recebe no bloco compilado memórias de verdade incerta ou deixa
de receber memórias boas, e o mantenedor, que precisa revisar cada `suspect` à mão. A flag
`verify --llm` já aparece no CLI (`packages/cli/src/index.ts:60`) e não faz nada; o passo 5 da
cascata em `docs/design.md` descreve o comportamento esperado. Não há números de quantas memórias
estão `suspect` hoje.

Quando isso entrar, `ai-memory verify --llm` mostra, para cada memória `suspect`, o veredicto do
LLM e o diff que ele propõe em `.memory/`; com `--fix` o diff é gravado e vai para o PR.

## Shape

Reusa o cliente de LLM do `ingest` (`llmClient`, `llmConfigFromEnv`, tipo `Complete`) injetado na
cascata, sem que `@ai-memory/verify` dependa de `@ai-memory/ingest`. As regras (quais memórias vão
ao LLM, parse do veredicto, efeito de cada veredicto, diff) ficam em `packages/verify`, testadas
com um `Complete` falso.

1. `ai-memory verify --llm [provider[:model]]` -> `cli/index.ts` (exists) - resolve o LLM
   (flag ou `AI_MEMORY_LLM`); sem config, exit 2 antes de verificar
2. `runCascade` (exists) - produz os `VerifyReport` como hoje
3. judge LLM (new) - para cada report com `next = suspect` e âncora `path`: monta o
   prompt (texto da memória, `git diff <verified.commit> -- <paths>` quando há `verified`, código
   atual), passa por `redact`, chama `Complete`, valida `{verdict, reason, text?}`
4. aplicação do veredicto (new) - devolve a memória proposta: `still-true` -> `active` e hashes
   atualizados; `false` -> `stale` com o motivo; `rewrite` -> corpo trocado, hashes atualizados,
   `active`; os três com `verified: {at: hoje, commit: HEAD, by: llm}`
5. out: sem `--fix`, diff unificado do arquivo atual contra o proposto no stdout; com `--fix`,
   `save` (exists) grava em `.memory/`

```mermaid
flowchart LR
    A["1. cli/index.ts (exists)"] --> B["2. runCascade (exists)"]
    B -->|next = suspect| C["3. judge LLM (new)"]
    B -->|outros| E
    C --> D["4. aplicação do veredicto (new)"]
    D --> E{"5. --fix?"}
    E -->|não| F["5. stdout"]
    E -->|sim| G["5. save (exists)"]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `verified.by: llm` passa a ser gravado (o valor já existe no schema, ninguém o grava hoje) |
| stored data | nothing to migrate - só memórias julgadas mudam, e só com `--fix` |
| readers | `compile` e o hook leem `status`; uma memória que sai de `suspect` para `active` volta ao bloco compilado |
| CLI | `--llm` deixa de ser booleano e aceita `[provider[:model]]`, como no `ingest` |

```mermaid
erDiagram
    Memory ||--o{ Anchor : "ancorada em"
    Memory ||--o{ Check : "verificada por"
    Memory ||--o| Verified : "última verificação"
```

New: nothing - usa campos existentes (`status`, `body`, `anchors[].hash`, `checks[].hash`, `verified`).

```mermaid
stateDiagram-v2
    active --> suspect : âncora mudou, sem check decisivo
    suspect --> active : llm still-true / rewrite
    suspect --> stale : llm false
    suspect --> suspect : llm falhou, resposta inválida ou sem âncora de código
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `ai-memory verify --llm [provider[:model]]` | `--base`, `--fix`; `AI_MEMORY_LLM`, `ANTHROPIC_API_KEY`/`OLLAMA_HOST` | por memória julgada: `llm      <id>  <verdict>: <reason>` e o diff unificado (sem `--fix`) | `0`; `1` se alguma memória termina `stale`; `2` se não há LLM configurado | quem roda o CLI no repo |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| None - o formato da resposta do LLM é interno, `verified.by: llm` já existe no schema e o diff é gerado sem dependência nova | - | - |

- Nothing else in this change is hard to reverse

## Criteria

### S1: o LLM decide as memórias suspect (P1)

`verify --llm` julga cada memória suspect e propõe o resultado.

**Acceptance Criteria**

1. WHEN `verify --llm` roda e uma memória termina a cascata com `next = suspect` e tem ao menos uma âncora `path` THEN o sistema SHALL chamar o LLM uma vez para ela
   - memória já `suspect` antes e sem mudança → chamada; memória `active` com check pass → nenhuma chamada
2. The sistema SHALL enviar ao LLM o corpo da memória, o código atual de cada âncora `path` e, quando
   `verified.commit` existe, o `git diff <verified.commit> -- <paths>`, tudo passado por `redact`
   - âncora contendo `sk-ant-...` → o prompt contém `[REDACTED]`, não o token
3. WHEN o LLM responde `still-true` THEN a memória proposta SHALL ter `status: active`, os hashes de
   âncora e de `data` recalculados e `verified.by: llm` com o commit `HEAD`
4. WHEN o LLM responde `false` THEN a memória proposta SHALL ter `status: stale` e a linha impressa
   SHALL conter o motivo dado pelo LLM
5. WHEN o LLM responde `rewrite` com `text` THEN a memória proposta SHALL ter o corpo igual a `text`,
   `status: active`, hashes recalculados e `verified.by: llm`
6. IF a resposta não é JSON válido com `verdict` em `still-true|false|rewrite`, ou é `rewrite` sem `text` não vazio THEN o sistema SHALL manter a memória `suspect`, imprimir um aviso e seguir
   - `{"verdict":"rewrite"}` → suspect; resposta com cerca markdown em volta do JSON válido → aceita
7. IF a memória suspect não tem âncora `path` THEN o sistema SHALL não chamar o LLM e mantê-la `suspect`

### S2: nada é gravado sem --fix (P1)

**Acceptance Criteria**

8. WHEN `verify --llm` roda sem `--fix` THEN o sistema SHALL imprimir o diff unificado entre o arquivo
   atual e o proposto de cada memória julgada e SHALL não alterar nenhum arquivo em `.memory/`
9. WHEN `verify --llm --fix` roda THEN o sistema SHALL gravar a memória proposta no seu arquivo em `.memory/`

### S3: falhas não derrubam o verify (P1)

**Acceptance Criteria**

10. IF `--llm` é passado sem provider e `AI_MEMORY_LLM` não está definido THEN o sistema SHALL sair
    com código 2 antes de verificar, com mensagem citando `AI_MEMORY_LLM`
11. IF a chamada ao LLM lança erro para uma memória THEN o sistema SHALL manter essa memória `suspect`,
    imprimir um aviso e julgar as demais; o exit code SHALL não mudar por causa disso
12. WHEN o LLM responde `false` para alguma memória THEN o exit code SHALL ser 1, como para qualquer `stale`

## Out of scope

| Excluded | Why |
| --- | --- |
| Julgar memórias empíricas (só check `data`, sem âncora `path`) | o veredicto depende de estatística, não de leitura de código; ficam `suspect` (critério 7) |
| Atualizar `verified` e hashes de âncora no `--fix` determinístico | correção separada, já combinada fora deste plano |
| Cache de veredictos entre execuções | sem evidência de custo; cada `verify --llm` julga de novo |
| Limite de memórias por execução | sem evidência de volume |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Saída sem --fix | diff unificado no terminal de cada arquivo .memory/ que mudaria; só `--llm --fix` grava | user: "Diff no terminal (Recomendado)" | y |
| LLM ausente ou falhando | sem config: exit 2 antes de verificar; falha numa memória: ela fica suspect, aviso, as outras seguem, exit code não muda por isso | user: "Avisa e segue (Recomendado)" | y |
| Quais memórias o LLM julga | toda memória cujo próximo status é suspect, inclusive as que já estavam suspect | user: "Todas suspect (Recomendado)" | y |
| Efeito dos veredictos | still-true → active + hashes; false → stale com motivo; rewrite → texto novo + hashes + active; todos `verified.by: llm` | user: "opção 1, mapa direto" | y |
| `--llm` aceita valor | `--llm [provider[:model]]`, padrão `AI_MEMORY_LLM`, igual ao `ingest` | consistência entre comandos | n |
| Memória sem `verified.commit` | prompt sem diff, só texto e código atual | não há base para o diff | n |
| Diff sem dependência nova | diff de linhas próprio, arquivos de memória são pequenos | evita dependência (seria um door) | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the source

## Sources

- `docs/design.md`, seção do algoritmo em cascata, passo 5 - binding - define veredictos e "nunca grava direto"
