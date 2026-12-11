# symbol-tree-sitter verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at c123275
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `symbol.test.ts` `pass para cada forma top-level em TS, JS e Python` | yes |
| C2 | `symbol.test.ts` `fail para nome em comentário, string ou variável local` | yes |
| C3 | `symbol.test.ts` `Classe.metodo em TS e Python` | parcial - o caso "m top-level fora de A" só é testado em Python (`A.n`); em TS o teste usa `B.m` (classe inexistente), não `A.m` com `m` top-level |
| C4 | `symbol.test.ts` `fail com target no motivo para símbolo ou arquivo ausente` | yes |
| C5 | `symbol.test.ts` `expect false inverte o resultado` | yes |
| C6 | `symbol.test.ts` `as 9 extensões decidem e as outras dão unknown` | yes |
| C7 | `symbol.test.ts` `target sem # ou nome vazio é inválido` | yes |
| C8 | `symbol.test.ts` `arquivo com erro de sintaxe decide sem lançar` | yes |
| C9 | `symbol.test.ts` `TS normaliza espaços e async e detecta tipo trocado` | yes |
| C10 | `symbol.test.ts` `const arrow, método e vírgula final` | yes |
| C11 | `symbol.test.ts` `Python com self, default e sem retorno` | yes |
| C12 | `symbol.test.ts` `fail cita assinatura encontrada e esperada` | yes |
| C13 | `symbol.test.ts` `overload passa se alguma declaração bater` | yes |
| C14 | `symbol.test.ts` `ausente falha e não chamável ou sem expect dá unknown` | yes (motivo só com `toBeTruthy`, aceitável: o claim pede "com motivo") |
| C15 | `symbolHash.test.ts` `muda só quando o corpo do símbolo muda` | yes |
| C16 | `symbolHash.test.ts` `export não entra no hash e decorator entra` | yes |
| C17 | `symbolHash.test.ts` `símbolo ausente devolve null` + `âncora com símbolo ausente fica sem hash e avisa` | yes |
| C18 | `symbolHash.test.ts` `sem símbolo ou extensão não suportada usa o arquivo inteiro` | yes |
| C19 | `symbolHash.test.ts` `hash antigo do arquivo intocado conta como não mudado` | yes |
| C20 | `symbolHash.test.ts` `--fix grava o hash do símbolo uma vez` | yes |
| C21 | `symbol.test.ts` `carrega as 4 gramáticas e aguenta chamadas simultâneas a frio` | yes |
| C22 | `symbol.test.ts` `falha ao carregar gramática dá unknown sem lançar` | yes |
| C23 | `symbolHash.test.ts` `mudar um declarador vizinho não muda o hash do símbolo` | yes |
| C24 | `symbol.test.ts` `target sem # ou nome vazio é inválido` | yes |
| C25 | `symbol.test.ts` `Classe.metodo em TS e Python` | yes |
| C26 | `symbolHash.test.ts` `âncora com símbolo ausente fica sem hash e avisa` | yes |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| Hash de `const` com vários declaradores cobre os irmãos: mudar `a` em `const a = 1, charge = ...` muda o hash de `charge` (AC 12) | exemplo próprio: `const a = 1, charge = (x) => x + 1` -> `const a = 2, ...` dá hash diferente; `symbols.ts` `jsTop` usa `n.text` da `lexical_declaration` inteira | usar o texto do `variable_declarator` (com a palavra-chave) no trecho do hash; teste com dois declaradores | `127009f` - C23 |
| Target com mais de um ponto é truncado em silêncio: `A.s.zzz` resolve como `A.s` e dá `pass`; `#.A` (dono vazio) resolve o top-level `A` | `symbols.ts` `name.split(".", 2)`; exemplo próprio `a.ts#.A` -> pass | tratar nome com >1 ponto ou segmento vazio como `target inválido` (unknown) e testar | `5674916` - C24 |
| Método TS declarado como campo arrow (`class A { m = () => ... }`) dá `fail` para `A.m` (AC 2 "a classe declara o método") | exemplo próprio: `a.ts#A.m` -> fail "não existe mais"; `members` só aceita `method_definition`/`method_signature` | aceitar `public_field_definition` cujo valor é função (com assinatura) ou registrar a exclusão no plano | `4dec7e0` - C25 |
| C3 não prova em TS o caso "`A.m` com `m` top-level fora de `A` -> fail" | `symbol.test.ts` usa `a.ts#B.m` (classe inexistente) em vez de `a.ts#A.m` com `A` sem `m` | adicionar `class A {}` + `function m` e asserir `A.m` -> fail em TS | `4dec7e0` - C25 (e C26 para o aviso do `add`) |
