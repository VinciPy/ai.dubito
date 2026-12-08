# Proposta: verificador `data` (memórias empíricas)

Status: implementado (`packages/verify/src/checks/data.ts`, adaptador JUnit em `checks/junit.ts`). O hash da fonte fica em `checks[].hash` e marca a memória como `suspect` quando o dado muda sem check decisivo. `ai-memory add --check data:...` grava o hash na criação e `ai-memory verify --fix` o atualiza quando o check passa (e grava as mudanças de status).

## Problema

Os verificadores atuais checam **fatos sobre o código**: o arquivo existe, o símbolo tem tal assinatura, o padrão (não) aparece. Os agentes também guardam **afirmações sobre como algo se comporta**, e essas ficam falsas quando os dados mudam, mesmo que nenhuma linha de código mude:

- "o `test_checkout` é instável, pode rodar de novo"
- "essa query é lenta, use o cache"
- "lr 3e-4 é o melhor neste dataset"

Como nenhum arquivo ancorado muda, a cascata atual nunca reverifica essas memórias. É aí que a memória desatualizada causa mais estrago sem ninguém perceber. O caso do teste instável mostra bem: quando o teste quebra de verdade, o agente continua mandando rodar de novo.

## Proposta

Um verificador `data` que roda uma consulta SQL sobre um **arquivo de dados versionado** e compara o resultado com uma expectativa, exigindo amostra mínima e com uma faixa de tolerância.

```yaml
checks:
  - kind: data
    target: ci/results.csv           # a fonte: CSV, TSV, JSON, JSONL, Parquet ou JUnit XML
    query: >
      select avg(failed) as v, count(*) as n
      from source where name = 'test_checkout'
    expect: { gt: 0.05 }             # memória vale enquanto v > 0.05
    min_n: 20                        # com n < 20 → unknown (não decide)
    hysteresis: { fail_below: 0.03, pass_above: 0.07 }
```

Semântica:

| Situação | Resultado |
| --- | --- |
| `n < min_n` | `unknown` (sobe na cascata ou vira `suspect`) |
| valor dentro de `expect` | `pass` |
| valor fora de `expect` (respeitando a histerese) | `fail`, com motivo: `stale  flaky-checkout  taxa de falha 0,8% (n=212), esperado > 5%` |
| arquivo ausente ou consulta inválida | `unknown` + aviso |

- **Seleção na cascata:** a memória entra para reverificação quando o diff toca qualquer arquivo de `source`. Além do código, passa a ser o **dado** que dispara a verificação.
- **Hash:** `anchor-hash` passa a cobrir também os arquivos de `source`.
- **Histerese:** sem ela, uma métrica perto do limite alterna entre `pass` e `fail` a cada commit. A memória só vira `fail` abaixo de `fail_below` e só volta a `pass` acima de `pass_above`.

No schema a fonte fica em `target`, como nos outros checks, e é exposta ao SQL como a tabela `source`. Na faixa da histerese o verificador devolve `unknown`, então a cascata mantém o status anterior sem precisar guardar estado.

## Decisões

1. **Só arquivos versionados no v1.** Assim o resultado continua determinístico, roda offline e no CI. Fontes ao vivo (API, banco de produção) ficam para depois, por causa de credenciais, privacidade e resultado que não se reproduz.
2. **SQL via DuckDB** em vez de uma DSL própria. Ele lê CSV, JSON e Parquet direto do arquivo, roda embutido no Node (`@duckdb/node-api`) e tem custo de dezenas de ms. JUnit XML precisa de um adaptador que converta para tabela antes da consulta.
3. **Consulta retorna uma linha com `v` e `n`.** Contrato simples: o verificador não interpreta o SQL, só lê as duas colunas.
4. **Custo esperado:** \~50 a 200 ms por check, abaixo do `command` e acima do `grep`.

## Casos de uso (do mais forte para o mais fraco)

| Caso | Memória típica | Fonte |
| --- | --- | --- |
| **Teste instável** (o caso para validar a ideia) | "`test_checkout` é instável" | JUnit XML do CI |
| Performance | "endpoint X fica abaixo de 200 ms" / "query Y é lenta" | resultado de benchmark versionado |
| Experimentos de ML | "lr 3e-4 é o melhor no dataset v2" | export do MLflow/W&B em CSV |
| Uso de produto | "quase ninguém usa o recurso X" | export de analytics |
| Custo e cota | "um turno do coach gasta \~N tokens" | log agregado em CSV |
| Distribuição/marketing | "carrossel segura mais que vídeo" | planilha de métricas por post |
| Dados de produção ao vivo | "a coluna X nunca é nula em prod" | fora do v1 |

## Validação antes de construir

Rodar `ai-memory ingest` sobre transcripts reais e classificar as memórias candidatas em **sobre o código** e **empíricas**.

- \~20% ou mais empíricas: a feature tem demanda e segue para o protótipo.
- \~2% ou menos: é nicho e fica no backlog.

Extensão possível do detector de sinais: marcar candidatas empíricas (frases com "é lento", "é instável", "funciona melhor", números com unidade) e sugerir um check `data` junto com a memória.

## Protótipo mínimo

1. `packages/verify`: verificador `data` com fonte CSV/JSON apenas, `expect` (`gt`, `lt`, `between`, `eq`) e `min_n`.
2. Schema (`packages/core`): `kind: data` no union de checks, com validação zod.
3. Fixture: repo de teste com `ci/results.csv` e uma memória "teste instável", nos dois estados (instável e estável).
4. Depois: adaptador de JUnit XML, histerese e seleção por diff dos arquivos de `source`.

## Questões em aberto

- A histerese é declarada pela memória ou tem um padrão global?
- Como representar janela de tempo ("últimos 30 dias") sem quebrar o determinismo? Opção: a consulta filtra por uma coluna de data relativa ao commit, não ao relógio.
- O `ingest` deve sugerir a consulta SQL ou só sinalizar "esta memória pede um check `data`"?
