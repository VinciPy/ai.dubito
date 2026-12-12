# symbol-* com tree-sitter

**Approved**: 2026-12-11 - user: "sim"
**Approved (plan changes during the fixes)**: 2026-12-11 - user: "aprovo as mudanças" (AD-003)

## Problem

Os checks `symbol-exists` e `symbol-signature` estão no schema, no prompt da destilação e no
README, mas sempre devolvem `unknown` (`packages/verify/src/checks/symbol.ts:4-5`). Uma memória
que depende só deles nunca recebe um veredicto decisivo e vira `suspect` quando o código muda. Além
disso, `hashAnchor` ignora o `symbol` (`packages/verify/src/hash.ts:20`) e calcula o hash do
arquivo inteiro. Mexer em qualquer outra função do arquivo marca como alterada a memória ancorada
em `charge`, e é esse o ruído de `suspect` que a tabela de riscos do `docs/design.md` quer evitar.
Quem paga é o mantenedor, que revisa `suspect` falsos à mão, e o agente, que deixa de receber
memórias boas. Não há números de quantas memórias são afetadas hoje.

Quando isso entrar, `dubito verify` dá `pass` ou `fail` com motivo para os checks `symbol-*` em
TS/JS e Python. Uma memória ancorada em `arquivo#símbolo` só é dada como alterada quando o
próprio símbolo muda.

## Shape

Reusa `hashText` de `hash.ts` (hash de arquivo inteiro) e a cascata existente. O parse fica num módulo único de
`packages/verify` que tanto o hash quanto os dois checks consultam. Todas as regras (resolver o
nome, delimitar o trecho, extrair e normalizar a assinatura, o fallback de compatibilidade) rodam
em `packages/verify` e são testadas com vitest sobre arquivos-fonte de fixture.

1. check `symbol-*` com `target: arquivo#nome`, ou âncora `{path, symbol}` -> `cascade.ts` (exists),
   que despacha para `checks/symbol.ts` ou para `hashAnchor`
2. parser de símbolos (new) - escolhe a gramática pela extensão, carrega `web-tree-sitter` uma vez
   (door 1), resolve `nome` ou `Classe.metodo` e devolve as declarações com o trecho e a assinatura
3. `checks/symbol.ts` (exists) - `symbol-exists`: `pass`/`fail` conforme `expect`;
   `symbol-signature`: compara a assinatura normalizada com o `expect` normalizado
4. `hashAnchor` (exists; embrulha `hashAnchorDetailed`, que também devolve o motivo da falha) - com `symbol` em linguagem suportada, devolve o hash do trecho
   (door 2)
5. `verifyMemory` (exists) - se o hash do símbolo difere do gravado, compara o gravado com o hash
   do arquivo inteiro; se bater e o símbolo existe, considera que não mudou (AD-001)
6. out: o relatório do `verify` como hoje; com `--fix`, `refreshVerified` (exists) grava o hash do
   símbolo no lugar do antigo

Todo `path`/`target` vindo do frontmatter passa por `confine.ts` (`resolveInside`, `globInside`):
caminho absoluto, `..` que escapa e symlink que sai da raiz (conferido por `realpath`) dão
`unknown` (`caminho fora do repositório`) nos checks e `null` em `hashAnchor`/`hashSource`; os globs
não atravessam symlink de diretório, mas listam symlink de arquivo e o `realpath` decide (destino dentro da raiz
vale, fora da raiz é descartado). Arquivo acima de 2 MiB (`MAX_FILE_BYTES`) não é lido por symbol nem por
`hashAnchor` com `symbol` em linguagem suportada (`unknown` `arquivo grande demais para o parse` / `null`; sem símbolo o hash do arquivo inteiro não tem limite, AC 14), e o parse tem limite de 2 s
via `progressCallback` da web-tree-sitter (`unknown` `tempo de parse excedido` / `null`). O `grep` limita o padrão a 200 caracteres, rejeita
grupo repetido que termina em quantificador ilimitado sem separador literal obrigatório, por heurística (`unknown` `padrão inválido ou grande demais`; `(\d+\.)+\d+` passa, `(a+)+$` e `(\w+\s?)+$` não) e pula
arquivo acima de 2 MiB com aviso no motivo. Motivos não ecoam mais que 200 caracteres (assinatura,
valor do `json-path`) e o erro de gramática sai sem caminho absoluto (`<pkg>` no lugar da raiz do
pacote). `dubito add` diferencia `arquivo#nome não existe; âncora sem hash` (ausente) de
`arquivo#nome: não foi possível calcular o hash (<motivo>); âncora sem hash` (falha).

```mermaid
flowchart LR
    A["1. cascade.ts (exists)"] -->|check symbol-*| C["3. checks/symbol.ts (exists)"]
    A -->|âncora com symbol| D["4. hashAnchor (exists)"]
    C --> B["2. parser de símbolos (new)"]
    D --> B
    D --> E["5. verifyMemory: fallback hash do arquivo (exists)"]
    E --> F["6. refreshVerified (exists)"]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `anchor.hash` com `symbol` deixa de ser o hash do arquivo e passa a ser o do trecho; quem lê: `verifyMemory`, `refreshVerified`, `judgeSuspects` (`llm.ts:98`) e `dubito add` (`commands.ts:168`), todos via `hashAnchor` |
| stored data | migração na leitura: um hash gravado que bate com o arquivo inteiro conta como não mudado, e o `--fix`/LLM regrava com o hash do símbolo; nenhum backfill |
| security | `path`/`target` do frontmatter deixam de ir direto a `join(root, path)`: `confine.ts` recusa o que sai da raiz em symbol, grep, json-path, path-exists, data e `hashAnchor`/`hashSource` |
| readers | `dubito add --anchor arquivo#símbolo` passa a gravar o hash do símbolo; o hook Rust não calcula hash e não muda |

```mermaid
erDiagram
    Memory ||--o{ Anchor : "ancorada em"
    Memory ||--o{ Check : "verificada por"
    Anchor }o--|| SourceFile : "path (+ symbol)"
    Check }o--|| SourceFile : "target arquivo#nome"
```

New: nothing - o schema não muda; só muda o significado de `hash` em âncoras com `symbol` (door 2).

## Surface

None - nothing consumed outside. O formato de `target` (`arquivo#nome`) e de `expect` já existe no
schema e no design; a CLI não muda.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. dependência de parse | `web-tree-sitter@0.25.x` + `tree-sitter-typescript@0.23.2`, `tree-sitter-javascript`, `tree-sitter-python` em `packages/verify/package.json`, carregando `tree-sitter-{typescript,tsx,javascript,python}.wasm` via `require.resolve`; os build scripts nativos desses pacotes ficam fora de `onlyBuiltDependencies` (AD-002) | binding nativo `tree-sitter`: exige toolchain e prebuilds, quebra no Windows e em Node novo |
| 2. semântica do hash de âncora com símbolo | `hash = sha256(texto de todas as declarações do símbolo, em ordem de fonte, sem os nós comment do tree-sitter e sem espaço em branco; em Python mantém a indentação inicial de cada linha)`; o trecho é o nó da declaração, com decorators em Python e sem `export` em TS/JS; sem símbolo ou em extensão não suportada, segue o hash do arquivo; com símbolo e gramática que não carrega, `null` (AD-001) | hash por arquivo para sempre: mantém o ruído de `suspect`; migração sem compatibilidade: gera `suspect` falso uma vez em toda memória antiga |
| 1b. versões fixadas (revisão de segurança) | as quatro dependências de parse em versão exata em `packages/verify/package.json` (`web-tree-sitter` 0.25.10, `tree-sitter-typescript` 0.23.2, `tree-sitter-javascript` 0.25.0, `tree-sitter-python` 0.25.0); `pnpm-lock.yaml` atualizado | `^`/`~`: um patch publicado depois entraria sem revisão num pacote que carrega WASM |
| 1a. como os build scripts ficam desligados (achado no build) | raiz `package.json`: `"pnpm": { "neverBuiltDependencies": ["tree-sitter-typescript", "tree-sitter-javascript", "tree-sitter-python"] }`; `web-tree-sitter@~0.25.10` | `onlyBuiltDependencies`: o repo não tem essa lista, e criá-la bloquearia os scripts de todas as outras dependências |

- Observação sobre 1a: o pnpm 10+ bloqueia scripts de build por padrão, então o `neverBuiltDependencies`
  deixa de ser o mecanismo que mantém os scripts nativos desligados; revisar na migração para o pnpm 10.
- `pnpm-lock.yaml` tem duas cópias de `tree-sitter-javascript`: `0.25.0` (direta) e `0.23.1`
  (transitiva de `tree-sitter-typescript@0.23.2`). Só registrado; nenhuma das duas roda scripts.
- Nothing else in this change is hard to reverse

## Criteria

### S1: `symbol-exists` decide (P1)

Um check `symbol-exists` devolve `pass` ou `fail` em TS/JS e Python.

**Acceptance Criteria**

1. WHEN `symbol-exists` aponta `arquivo#nome` declarado no módulo THEN o verify SHALL devolver `pass`
   - `function charge`, `class Charge`, `const charge = () =>`, `interface Charge`, `type Charge`,
     `def charge`, `class Charge:`, `export default function charge` → pass; `charge` só em comentário
     ou string → fail; `charge` como variável local dentro de outra função → fail
2. WHEN o `target` é `arquivo#Classe.metodo` e a classe declara o método THEN o verify SHALL
   devolver `pass`
   - TS `class A { m() {} }` com `A.m` → pass; Python `class A: def m(self)` com `A.m` → pass;
     `A.m` quando `m` é função top-level fora de `A` → fail
3. IF o símbolo ou o arquivo não existe e `expect` é ausente ou `true` THEN o verify SHALL devolver
   `fail` com motivo contendo o `target`
4. WHERE `expect` é `false` the verify SHALL inverter: ausente → `pass`, presente → `fail`
5. IF a extensão não é `.ts .tsx .mts .cts .js .jsx .mjs .cjs .py` THEN o verify SHALL devolver
   `unknown` com motivo `linguagem não suportada`
6. IF o `target` não tem `#` ou o nome está vazio THEN o verify SHALL devolver `unknown` com motivo
   `target inválido`
7. IF o arquivo tem erro de sintaxe THEN o verify SHALL decidir pelas declarações que o tree-sitter
   ainda reconhece, sem lançar exceção

### S2: `symbol-signature` decide (P1)

Um check `symbol-signature` compara a assinatura atual com o `expect`.

**Acceptance Criteria**

8. WHEN o símbolo é chamável (função, método, `const` com função) THEN o verify SHALL extrair `(<params como escritos>) => <retorno>` em TS/JS e
   `(<params como escritos>) -> <retorno>` em Python, sem `async`, sem a seta quando não há anotação
   de retorno, e comparar com o `expect` depois de remover o espaço em branco que não separa dois tokens de palavra
   (`readonly string[]` mantém o espaço) e as vírgulas finais antes de `)` e `>`, dos dois lados
   (desvio da redação original, que removia todo espaço: `readonlystring[]` virava igual)
   - TS `async function charge(amount: Money, customer: CustomerId): Promise<Receipt>` com
     `expect: "(amount: Money, customer: CustomerId) => Promise<Receipt>"` → pass;
     `expect: "(amount:Money,customer:CustomerId)=>Promise<Receipt>"` → pass; mesmo código com
     `amount: number` → fail
   - Python `def charge(self, amount: Money) -> Receipt:` com `expect: "(self, amount: Money) -> Receipt"`
     → pass; `def f(a, b=1)` com `expect: "(a, b=1)"` → pass; com `expect: "(a, b=1) -> None"` → fail
9. IF a assinatura não bate THEN o verify SHALL devolver `fail` com motivo contendo a assinatura
   encontrada e a esperada
10. IF o símbolo tem mais de uma declaração (overloads de TS) THEN o verify SHALL devolver `pass`
    se alguma delas bater
11. IF o símbolo ou o arquivo não existe THEN o verify SHALL devolver `fail`; IF não há `expect`, o
    símbolo não é chamável (classe, interface, type) ou a linguagem não é suportada THEN SHALL
    devolver `unknown` com o motivo

### S3: hash da âncora cobre só o símbolo (P1)

Uma memória ancorada em `arquivo#símbolo` só é dada como alterada quando o símbolo muda.

**Acceptance Criteria**

12. WHEN uma âncora tem `symbol` num arquivo suportado THEN `hashAnchor` SHALL devolver o hash
    do trecho das declarações do símbolo (comentários removidos pelos nós comment, não por regex), de modo que mudar outra função do mesmo arquivo não muda o
    hash e mudar o corpo do símbolo muda
    - editar `refund` em `charge.ts` → hash de `charge.ts#charge` igual; trocar `+` por `-` no corpo
      de `charge` → hash diferente; só reformatar ou comentar `charge` → hash igual
    - em Python a indentação é sintaxe e entra no hash (mover um `return` para fora do `if` muda o hash; espaço interno e comentário não), o que muda uma vez o hash de símbolo Python gravado antes deste commit
13. IF o símbolo não é encontrado ou a gramática não carrega THEN `hashAnchor` SHALL devolver `null` (o verify vê hash mudado;
    `dubito add` avisa e grava a âncora sem hash, como já faz com arquivo inexistente)
14. WHERE a âncora não tem `symbol` ou a extensão não é suportada `hashAnchor` SHALL seguir
    devolvendo o hash do arquivo inteiro, idêntico ao de hoje e sem o limite de 2 MiB
15. IF o símbolo existe e só o hash do arquivo inteiro bate com o gravado THEN o verify SHALL tratar a âncora como não mudada (`hashChanged = false`), e `verify --fix` SHALL
    regravar a âncora com o hash do símbolo e atualizar `verified` (AD-001)
    - memória antiga, arquivo intocado → status mantido, sem `suspect`; memória antiga, outra
      função do arquivo editada → hash do arquivo difere: segue para os checks como hoje; símbolo ausente (typo ou removido) → `hashChanged = true`, o hash antigo do arquivo não vale

## Out of scope

| Excluded | Why |
| --- | --- |
| Linguagens além de TS/JS e Python | não-objetivo do design (`docs/design.md`, "Símbolos fora de TS/JS e Python") |
| Símbolos aninhados além de `Classe.metodo` (funções internas, namespaces, `A.B.c`) | escopo escolhido pelo user: top-level + `Classe.metodo` |
| `namespace A.B` (nome composto) e `declare module "x"` (nome string) | o parser só resolve namespace/module de nome simples; se o símbolo não é achado e o arquivo tem uma dessas formas no topo, `symbol-*` dá `unknown` (`forma não suportada: namespace composto ou módulo com nome em string`) e `hashAnchor` dá `null` com o mesmo motivo, em vez de `fail` |
| Comparação semântica de tipos (aliases, ordem de union, `Array<T>` vs `T[]`) | user escolheu texto normalizado |
| Incluir `symbol-signature` no prompt da destilação (`distill.ts:58`) | muda o comportamento do extrator com LLM; vira item próprio |
| Prova de ausência de ReDoS no `grep` | o limite de 200 caracteres e a heurística de quantificador aninhado são mitigação: alternância sobreposta como `(a|a)*` e separador que sobrepõe o quantificador como `(.*a)*` passam, e um grupo perigoso só é barrado se não houver literal obrigatório no fim (limitação documentada); a troca para ripgrep (motor sem backtracking) fecha o assunto |
| Usar tree-sitter no `grep` ou no hook Rust | o hook só lê o índice; o grep troca para ripgrep em outro item |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Nomes aceitos no `target` | top-level (function, class, const/let com função, interface, type, enum em TS; def, class em Python) + `Classe.metodo` | user escolheu "Top-level + Classe.metodo" | y |
| Forma de comparar assinatura | texto normalizado `(params) => Ret` / `(params) -> Ret` | user escolheu "Texto normalizado" | y |
| Binding do tree-sitter | `web-tree-sitter` (WASM) | user escolheu WASM (AD-002) | y |
| Migração do hash de âncoras com símbolo | fallback: hash do arquivo que ainda bate conta como não mudado | user escolheu a opção 1 (AD-001) | y |
| `self`/`cls` em métodos Python | mantidos como escritos na assinatura | texto normalizado literal, sem casos especiais | n |
| Trecho do hash em TS/JS | nó da declaração sem a palavra `export`; em Python inclui decorators | exportar ou deixar de exportar não muda o corpo; decorator muda o comportamento | n |
| Overloads / declarações repetidas | hash cobre todas em ordem de fonte; signature passa se alguma bater | uma assinatura válida basta para a regra continuar verdadeira | n |
| `const` sem função (`const X = 1`) | conta para `symbol-exists`; `symbol-signature` dá `unknown` | não é chamável | n |
| `symbol-exists` com arquivo inexistente | `fail` (não `unknown`) | o símbolo não existe; o motivo diz qual arquivo falta | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the source

## Sources

- `docs/design.md`, seções "Schema da memória" e "Verificadores" - binding - formato de `target`/`expect`, hash do trecho do símbolo, tree-sitter para TS/JS e Python
- `README.md:131,195` - binding - os dois checks são o próximo item da Fase 2
