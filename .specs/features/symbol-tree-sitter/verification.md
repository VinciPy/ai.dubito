# symbol-tree-sitter verification

**Verdict**: PASS
**Proofs**: `proofs.md` at 6b8572a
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
| C27 | `symbolHash.test.ts` `só comentários da linguagem saem do trecho (nós comment, não regex)` | yes (`//` Python, `#` final, `#n`, TS; cobre também o hash sem símbolo) |
| C28 | `symbolHash.test.ts` `não grava hash de arquivo inteiro na âncora com símbolo` | yes |
| C29 | `symbolHash.test.ts` `símbolo ausente não herda o hash antigo do arquivo` | yes (assere `hashChanged` true) |
| C30 | `symbol.test.ts` `falha de Parser.init não fica guardada e a próxima chamada tenta de novo` | yes |
| C31 | `symbol.test.ts` `falha tardia de um carregador antigo não apaga o cache do carregador novo` | yes (`calls` toBe 1 falha se o cache novo for apagado) |
| C32 | `symbol.test.ts` `reconhece declare, export declare, namespace e abstract` | parcial - só `namespace N` com identificador simples; `namespace A.B` e `declare module "x"` dão `fail` (achado) |
| C33 | `symbol.test.ts` `inclui os parâmetros de tipo como escritos` | yes |
| C34 | `symbol.test.ts` `getter e setter não são chamáveis mas existem` | yes (confirmado por exemplo próprio: `get m`/`set m` pass e unknown) |
| C35 | `symbol.test.ts` `encontra def/class em if, try e com de topo` | yes |
| C36 | `symbol.test.ts` `normaliza espaço só entre tokens de palavra e descarta async` | yes |
| C37 | `symbol.test.ts` `normaliza espaço só entre tokens de palavra e descarta async` | yes (mesmo teste de C36, três linguagens) |
| C38 | `confine.test.ts` `aceita dentro da raiz e recusa absoluto, .. e symlink que sai` | parcial - não cobre raiz que é symlink, nem symlink de arquivo que aponta para dentro da raiz (que `globInside` descarta, ver achado) |
| C39 | `confine.test.ts` `symbol-exists, symbol-signature e hashAnchor recusam caminho fora` | yes |
| C40 | `confine.test.ts` `grep, json-path e path-exists dão unknown fora da raiz` + `grep e path-exists não seguem symlink para fora` | parcial - prova o que sai, não que symlink interno legítimo continua decidindo (grep dá `fail`/`pass` falso) |
| C41 | `confine.test.ts` `data e hashSource recusam glob fora da raiz` | yes |
| C42 | `confine.test.ts` `arquivo acima de 2 MiB dá unknown nos checks symbol e null em hashAnchor, sem parse` | parcial - o `edge.ts` de 2 MiB sem símbolo mostra que o hash do arquivo inteiro ainda passa nesse tamanho, mas nenhum teste prova o que acontece acima dele sem símbolo (achado: AC 14 regride) |
| C43 | `confine.test.ts` `parse que passa do tempo dá unknown nos checks e null em hashAnchor` | parcial - usa `setParseTimeout(0)`, cancela no primeiro callback; não prova que um parse de 2 s em andamento é interrompido |
| C44 | `grep.test.ts` `rejeita quantificador aninhado óbvio e padrão longo, mas aceita padrões comuns` | parcial - lista de aceitos não inclui `(\d+\.)+\d+`, que a heurística rejeita |
| C45 | `grep.test.ts` `pula arquivo acima de 2 MiB e avisa no motivo` | yes |
| C46 | `reasons.test.ts` `a assinatura ecoada em symbol-signature é truncada a 200 caracteres` | yes |
| C47 | `reasons.test.ts` `erro de gramática sai sem caminho absoluto, com <pkg> ...` | yes |
| C48 | `reasons.test.ts` `json-path trunca o valor lido a 200 caracteres` | yes |
| C49 | `deps.test.ts` `web-tree-sitter e as gramáticas estão fixadas em versão exata` | parcial - checa só o `package.json`; o `--frozen-lockfile` do claim não é provado pelo teste |
| C50 | `symbolHash.test.ts` `hashAnchorDetailed dá hash, ausência sem motivo e falha com motivo; hashAnchor segue igual` | yes |
| C51 | `symbolHash.test.ts` `símbolo ausente mantém o texto antigo; falha de gramática, tamanho e caminho citam o motivo` | yes |
| C52 | `confine.test.ts` `AC 14: hash sem símbolo não tem limite de tamanho` | yes (assere `hashText(body)` acima de 2 MiB em `.ts` sem símbolo e `.go` com símbolo, e `null` com motivo com símbolo em `.ts`; exemplo próprio com `.py` e `.md` de 5 MiB confirma) |
| C53 | `confine.test.ts` `symlink de arquivo para dentro da raiz` | yes (`grep` present e absent, `hashSource`, destino fora descartado, quebrado sem lançar; exemplo próprio com symlink relativo também passa) |
| C54 | `symbol.test.ts` `namespace composto e módulo com nome em string` | yes (unknown nos dois checks e `{hash:null, reason}`; símbolo achado e `fail` sem a forma seguem) |
| C55 | `grep.test.ts` `aceita grupo repetido com separador literal obrigatório e barra o que o separador opcional deixa perigoso` | yes (aceitos e barrados nomeados; exemplos próprios `(\w+\s)+x`, `(\d{1,3}\.){3}\d+` aceitos, `(x+x+)+y`, `(a+|b)+c`, `(a{2,})+` barrados; `(ab*)+` barrado, conservador) |
| C56 | `symbolHash.test.ts` `Python: a indentação conta ...` | yes (return dentro e fora do `if`, método em classe, espaço interno e comentário iguais, TS igual) |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| Hash de `const` com vários declaradores cobre os irmãos: mudar `a` em `const a = 1, charge = ...` muda o hash de `charge` (AC 12) | exemplo próprio: `const a = 1, charge = (x) => x + 1` -> `const a = 2, ...` dá hash diferente; `symbols.ts` `jsTop` usa `n.text` da `lexical_declaration` inteira | usar o texto do `variable_declarator` (com a palavra-chave) no trecho do hash; teste com dois declaradores | `127009f` - C23 |
| Target com mais de um ponto é truncado em silêncio: `A.s.zzz` resolve como `A.s` e dá `pass`; `#.A` (dono vazio) resolve o top-level `A` | `symbols.ts` `name.split(".", 2)`; exemplo próprio `a.ts#.A` -> pass | tratar nome com >1 ponto ou segmento vazio como `target inválido` (unknown) e testar | `5674916` - C24 |
| Método TS declarado como campo arrow (`class A { m = () => ... }`) dá `fail` para `A.m` (AC 2 "a classe declara o método") | exemplo próprio: `a.ts#A.m` -> fail "não existe mais"; `members` só aceita `method_definition`/`method_signature` | aceitar `public_field_definition` cujo valor é função (com assinatura) ou registrar a exclusão no plano | `4dec7e0` - C25 |
| C3 não prova em TS o caso "`A.m` com `m` top-level fora de `A` -> fail" | `symbol.test.ts` usa `a.ts#B.m` (classe inexistente) em vez de `a.ts#A.m` com `A` sem `m` | adicionar `class A {}` + `function m` e asserir `A.m` -> fail em TS | `4dec7e0` - C25 (e C26 para o aviso do `add`) |
| Âncora sem `symbol` em arquivo acima de 2 MiB passa a dar `hash: null` (AC 14 prometia o hash do arquivo inteiro "idêntico ao de hoje"); no verify o `a.hash` gravado nunca bate e a memória fica `hashChanged` para sempre; `dubito add` grava sem hash e avisa | `hash.ts` `hashAnchorDetailed` chama `readSource` (limite de 2 MiB) antes do ramo `!symbol`; exemplo próprio: `big.go` de 2 MiB + 1 byte -> `{hash:null, reason:"arquivo grande demais para o parse"}`; `confine.test.ts:120` só testa 2 MiB exatos | aplicar o limite só quando há `symbol` com `langOf`; sem símbolo, ler e hashear como antes (ou `hashText` em streaming); testar um arquivo sem símbolo acima do limite | `088ebe8` - C52 |
| `grep`, `path-exists` e `data`/`hashSource` ignoram em silêncio arquivo que é symlink (mesmo para dentro da raiz): `grep` com `expect: absent` dá `pass` falso e `present` dá `fail` falso; `hashSource` dá `null` | exemplo próprio: `lnk.ts -> real/x.ts`; `globInside("*.ts")` devolve `[]`, `grep lnk.ts:::\s*number absent` -> pass com `: number` no alvo; `confine.ts` `fg(... followSymbolicLinks:false)` | listar com `followSymbolicLinks:false` mas incluir symlinks de arquivo (`onlyFiles:false` + `lstat`) e deixar `resolveInside` decidir; testar symlink interno para arquivo | `849dfcf` - C53 |
| Mudança de plano sem aprovação dos AC 8, 12, 13, 15 e da door 2: o hash do símbolo deixou de ser `hashText` (`sha256` do texto sem espaço, sem `normalize`), então todo hash de símbolo gravado antes de `2428f3b` deixa de bater uma vez e vira `hashChanged`; o fallback de AC 15 só cobre hash de arquivo inteiro. AC 8 trocou "remover todo espaço" por "manter espaço entre palavras" | `plan.md` AC 8/12/13/15 e door 2 reescritos com a linha `**Approved**` ainda de antes; `hash.ts` `hashSymbolText`; `git diff 650e71b..HEAD -- plan.md` | o usuário precisa confirmar as quatro mudanças e a quebra única dos hashes de símbolo antigos (ou aceitar o rehash via `verify --fix`); registrar em `Approved` | AD-003 (`7bfeb21`) e `**Approved**` no plano - aprovação do usuário |
| `namespace A.B { }` (nome pontuado) e `declare module "x"` (nome string) dão `fail` "não existe mais" em `symbol-exists`; C32 diz "namespace/declare module reconhecidos" | exemplo próprio: `n.ts#A`, `n.ts#A.B`, `n.ts#x.h` -> fail; `jsDecls` exige `id.type === "identifier"` | dar `unknown` (não `fail`) para forma não suportada, ou reconhecer `nested_identifier`/string; ajustar o texto de C32 | `8fa0d2a` - C54 |
| Heurística de ReDoS bloqueia padrão comum e seguro: `(\d+\.)+\d+` (versão), com `unknown`; sem teste que o nomeie | exemplo próprio: `hasNestedQuantifier("(\d+\.)+\d+")` -> true; C44 só lista aceitos sem esse caso | documentar a limitação no README do `grep` e no motivo do `unknown`, e acrescentar o caso a C44 | `99ab865` - C55 |
| `hashSymbolText` remove todo espaço, inclusive indentação de Python: mover um `return` para fora de um `if` (mesmos tokens) não muda o hash | `hash.ts` `hashSymbolText` (`replace(/\s+/g, "")`); decisão herdada do `normalize`, nenhum teste ou AC discute Python | para Python, manter a indentação (ou ao menos as quebras de linha) no trecho; ou registrar a limitação no plano | `bc15ae6` - C56 |
