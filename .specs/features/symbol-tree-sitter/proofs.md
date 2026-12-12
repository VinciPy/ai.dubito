# symbol-tree-sitter proofs

**HEAD**: 2e6479d
**Tree**: clean
**Shell**: /bin/sh
**Result**: 59 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-exists > pass para cada forma top-level em TS, JS e P` | pass |
| C2 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-exists > fail para nome em comentário, string ou vari` | pass |
| C3 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-exists > Classe.metodo em TS e Python` | pass |
| C4 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-exists > fail com target no motivo para símbolo ou ar` | pass |
| C5 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-exists > expect false inverte o resultado` | pass |
| C6 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-exists > as 9 extensões decidem e as outras dão unkno` | pass |
| C7 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-exists > target sem # ou nome vazio é inválido` | pass |
| C8 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-exists > arquivo com erro de sintaxe decide sem lança` | pass |
| C9 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-signature > TS normaliza espaços e async e detecta ti` | pass |
| C10 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-signature > const arrow, método e vírgula final` | pass |
| C11 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-signature > Python com self, default e sem retorno` | pass |
| C12 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-signature > fail cita assinatura encontrada e esperad` | pass |
| C13 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-signature > overload passa se alguma declaração bater` | pass |
| C14 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-signature > ausente falha e não chamável ou sem expec` | pass |
| C15 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > hashAnchor > muda só quando o corpo do símbolo muda` | pass |
| C16 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > hashAnchor > export não entra no hash e decorator entra` | pass |
| C17 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > hashAnchor > símbolo ausente devolve null` | pass |
| C17 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > add > âncora com símbolo ausente fica sem hash e avisa` | pass |
| C18 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > hashAnchor > sem símbolo ou extensão não suportada usa o` | pass |
| C19 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > migração > hash antigo do arquivo intocado conta como nã` | pass |
| C20 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > migração > --fix grava o hash do símbolo uma vez` | pass |
| C21 | `run unit / ✓ packages/verify/src/symbol.test.ts > parser > carrega as 4 gramáticas e aguenta chamadas simultân` | pass |
| C22 | `run unit / ✓ packages/verify/src/symbol.test.ts > parser > falha ao carregar gramática dá unknown e hash null ` | pass |
| C23 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > hashAnchor com vários declaradores > mudar um declarador` | pass |
| C24 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-exists > target sem # ou nome vazio é inválido` | pass |
| C25 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-exists > Classe.metodo em TS e Python` | pass |
| C26 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > add > âncora com símbolo ausente fica sem hash e avisa` | pass |
| C27 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > hash do trecho e comentários > só comentários da linguag` | pass |
| C28 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > add com gramática indisponível > não grava hash de arqui` | pass |
| C29 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > migração > símbolo ausente não herda o hash antigo do ar` | pass |
| C30 | `run unit / ✓ packages/verify/src/symbol.test.ts > carregador de gramáticas > falha de Parser.init não fica gua` | pass |
| C31 | `run unit / ✓ packages/verify/src/symbol.test.ts > carregador de gramáticas > falha tardia de um carregador ant` | pass |
| C32 | `run unit / ✓ packages/verify/src/symbol.test.ts > declarações ambient, namespace e abstract > reconhece declar` | pass |
| C33 | `run unit / ✓ packages/verify/src/symbol.test.ts > assinatura com genéricos, accessors, async e normalização > ` | pass |
| C34 | `run unit / ✓ packages/verify/src/symbol.test.ts > assinatura com genéricos, accessors, async e normalização > ` | pass |
| C35 | `run unit / ✓ packages/verify/src/symbol.test.ts > assinatura com genéricos, accessors, async e normalização > ` | pass |
| C36 | `run unit / ✓ packages/verify/src/symbol.test.ts > assinatura com genéricos, accessors, async e normalização > ` | pass |
| C37 | `run unit / ✓ packages/verify/src/symbol.test.ts > assinatura com genéricos, accessors, async e normalização > ` | pass |
| C38 | `run unit / ✓ packages/verify/src/confine.test.ts > resolveInside > aceita dentro da raiz e recusa absoluto, ..` | pass |
| C39 | `run unit / ✓ packages/verify/src/confine.test.ts > caminhos do frontmatter ficam dentro da raiz > symbol-exist` | pass |
| C40 | `run unit / ✓ packages/verify/src/confine.test.ts > caminhos do frontmatter ficam dentro da raiz > grep, json-p` | pass |
| C40 | `run unit / ✓ packages/verify/src/confine.test.ts > caminhos do frontmatter ficam dentro da raiz > grep e path-` | pass |
| C41 | `run unit / ✓ packages/verify/src/confine.test.ts > caminhos do frontmatter ficam dentro da raiz > data e hashS` | pass |
| C42 | `run unit / ✓ packages/verify/src/confine.test.ts > limites de tamanho e de tempo do parse > arquivo acima de 2` | pass |
| C43 | `run unit / ✓ packages/verify/src/confine.test.ts > limites de tamanho e de tempo do parse > parse que passa do` | pass |
| C44 | `run unit / ✓ packages/verify/src/grep.test.ts > grep contra ReDoS (mitigação) > rejeita quantificador aninhado` | pass |
| C45 | `run unit / ✓ packages/verify/src/grep.test.ts > grep contra ReDoS (mitigação) > pula arquivo acima de 2 MiB e ` | pass |
| C46 | `run unit / ✓ packages/verify/src/reasons.test.ts > motivos não vazam conteúdo nem caminhos > a assinatura ecoa` | pass |
| C47 | `run unit / ✓ packages/verify/src/reasons.test.ts > motivos não vazam conteúdo nem caminhos > erro de gramática` | pass |
| C48 | `run unit / ✓ packages/verify/src/reasons.test.ts > motivos não vazam conteúdo nem caminhos > json-path trunca ` | pass |
| C49 | `run unit / ✓ packages/verify/src/deps.test.ts > dependências de parse > web-tree-sitter e as gramáticas estão ` | pass |
| C50 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > aviso do add por motivo > hashAnchorDetailed dá hash, au` | pass |
| C51 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > aviso do add por motivo > símbolo ausente mantém o texto` | pass |
| C52 | `run unit / ✓ packages/verify/src/confine.test.ts > AC 14: hash sem símbolo não tem limite de tamanho > arquivo` | pass |
| C53 | `run unit / ✓ packages/verify/src/confine.test.ts > symlink de arquivo para dentro da raiz > é aceito por path-` | pass |
| C54 | `run unit / ✓ packages/verify/src/symbol.test.ts > namespace composto e módulo com nome em string > dão unknown` | pass |
| C55 | `run unit / ✓ packages/verify/src/grep.test.ts > grep contra ReDoS (mitigação) > aceita grupo repetido com sepa` | pass |
| C56 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > hash do trecho e comentários > Python: a indentação cont` | pass |
| Build | `pnpm typecheck` | pass |

## Output

`Run unit` - exit 0

```
 ✓ packages/verify/src/symbolHash.test.ts > migração > hash antigo do arquivo intocado conta como não mudado
 ✓ packages/verify/src/symbolHash.test.ts > migração > símbolo ausente não herda o hash antigo do arquivo
 ✓ packages/verify/src/symbolHash.test.ts > migração > --fix grava o hash do símbolo uma vez
 ✓ packages/verify/src/symbolHash.test.ts > hashAnchor com vários declaradores > mudar um declarador vizinho não muda o hash do símbolo
 ✓ packages/verify/src/symbolHash.test.ts > hash do trecho e comentários > só comentários da linguagem saem do trecho (nós comment, não regex)
 ✓ packages/verify/src/symbolHash.test.ts > hash do trecho e comentários > Python: a indentação conta (mover return para fora do if muda o hash); espaço interno e comentário não
 ✓ packages/verify/src/symbolHash.test.ts > hash do trecho e comentários > hash sem símbolo segue idêntico ao hashText do arquivo
 ✓ packages/verify/src/confine.test.ts > limites de tamanho e de tempo do parse > parse que passa do tempo dá unknown nos checks e null em hashAnchor 810ms
 ✓ packages/verify/src/confine.test.ts > AC 14: hash sem símbolo não tem limite de tamanho > arquivo acima de 2 MiB sem símbolo ou em extensão não suportada dá o hash do arquivo inteiro; com símbolo dá null com motivo
 ✓ packages/verify/src/confine.test.ts > symlink de arquivo para dentro da raiz > é aceito por path-exists, grep e hashSource; para fora é descartado; quebrado não lança

 Test Files  6 passed (6)
      Tests  55 passed (55)
   Start at  21:16:22
   Duration  1.71s (transform 588ms, setup 0ms, collect 1.42s, tests 1.73s, environment 1ms, prepare 518ms)
```
