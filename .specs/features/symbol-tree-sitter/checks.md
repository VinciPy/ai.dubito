# symbol-* com tree-sitter checks

Build: `pnpm typecheck`
Run unit: `pnpm vitest run packages/verify/src/symbol.test.ts packages/verify/src/symbolHash.test.ts packages/verify/src/confine.test.ts packages/verify/src/grep.test.ts packages/verify/src/reasons.test.ts packages/verify/src/deps.test.ts --reporter=verbose`
Plan: `.specs/features/symbol-tree-sitter/plan.md`

56 checks in 3 slices · 2 one-way doors · 0 open, of which 0 block

## Checks

### S1 - `symbol-exists` decide

**C1** - `symbol-exists` dá `pass` para cada forma top-level: TS `function`, `class`, `const` com arrow, `interface`, `type`, `enum`, `export default function`; JS `function` e `const` com function expression; Python `def` e `class` (AC 1)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-exists > pass para cada forma top-level em TS, JS e Python

**C2** - `symbol-exists` dá `fail` quando o nome aparece só em comentário, só em string ou só como variável local dentro de outra função (AC 1)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-exists > fail para nome em comentário, string ou variável local

**C3** - `Classe.metodo` dá `pass` em TS e em Python quando o método está na classe, e `fail` quando `m` é função top-level fora de `A` (AC 2)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-exists > Classe.metodo em TS e Python

**C4** - Símbolo ausente e arquivo ausente dão `fail` com o `target` no motivo, com `expect` ausente e com `expect: true` (AC 3)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-exists > fail com target no motivo para símbolo ou arquivo ausente

**C5** - Com `expect: false`, símbolo ausente dá `pass` e presente dá `fail` (AC 4)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-exists > expect false inverte o resultado

**C6** - Cada uma das 9 extensões (`.ts .tsx .mts .cts .js .jsx .mjs .cjs .py`) decide, e `.go` e `.rb` dão `unknown` com motivo `linguagem não suportada` (AC 5)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-exists > as 9 extensões decidem e as outras dão unknown

**C7** - `target` sem `#` e `target` `arquivo#` dão `unknown` com motivo `target inválido` (AC 6)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-exists > target sem # ou nome vazio é inválido

**C8** - Arquivo com erro de sintaxe depois da declaração de `ok` dá `pass` para `ok`, `fail` para um nome ausente, e não lança (AC 7)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-exists > arquivo com erro de sintaxe decide sem lançar

### S2 - `symbol-signature` decide

**C9** - TS `async function charge(amount: Money, customer: CustomerId): Promise<Receipt>` dá `pass` contra `(amount: Money, customer: CustomerId) => Promise<Receipt>` e contra a versão sem espaços, e `fail` com `amount: number` no código (AC 8)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-signature > TS normaliza espaços e async e detecta tipo trocado

**C10** - `const` com arrow, método de classe TS e vírgula final nos params comparam pela mesma forma `(params) => Ret` (AC 8)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-signature > const arrow, método e vírgula final

**C11** - Python `def charge(self, amount: Money) -> Receipt` dá `pass` contra `(self, amount: Money) -> Receipt`; `def f(a, b=1)` dá `pass` contra `(a, b=1)` e `fail` contra `(a, b=1) -> None` (AC 8)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-signature > Python com self, default e sem retorno

**C12** - Assinatura diferente dá `fail` com a encontrada e a esperada no motivo (AC 9)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-signature > fail cita assinatura encontrada e esperada

**C13** - Overloads TS: `expect` igual à segunda declaração dá `pass`; igual a nenhuma dá `fail` (AC 10)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-signature > overload passa se alguma declaração bater

**C14** - Símbolo ou arquivo ausente dá `fail`; sem `expect`, com classe, `interface`, `type` ou `const X = 1`, e com `.go`, dá `unknown` com motivo (AC 11)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-signature > ausente falha e não chamável ou sem expect dá unknown

### S3 - hash da âncora cobre só o símbolo

**C15** - `hashAnchor(path, "charge")`: igual depois de editar `refund` no mesmo arquivo, igual depois de só reformatar ou comentar `charge`, diferente depois de trocar `+` por `-` no corpo de `charge`; vale em TS e em Python (AC 12)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > hashAnchor > muda só quando o corpo do símbolo muda

**C16** - Adicionar ou remover `export` de `charge` não muda o hash; adicionar um decorator em Python muda (AC 12, Landing door 2)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > hashAnchor > export não entra no hash e decorator entra

**C17** - Símbolo ausente: `hashAnchor` devolve `null`, e `dubito add --anchor arquivo#nada` grava a âncora sem `hash` e imprime um aviso (AC 13)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > hashAnchor > símbolo ausente devolve null
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > add > âncora com símbolo ausente fica sem hash e avisa

**C18** - Sem `symbol`, e com `symbol` em `.go`, o hash é igual a `hashText` do arquivo inteiro (AC 14)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > hashAnchor > sem símbolo ou extensão não suportada usa o arquivo inteiro

**C19** - Memória `active` com âncora `arquivo#charge` e hash gravado do arquivo inteiro, arquivo intocado: `verifyMemory` dá `hashChanged: false` e `next: active`; editada outra função do arquivo, `hashChanged: true` (AC 15)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > migração > hash antigo do arquivo intocado conta como não mudado

**C20** - Na mesma memória com hash antigo e check `pass`, `refreshVerified` grava o hash do símbolo e atualiza `verified`; uma segunda chamada devolve `false` e não muda nada (AC 15)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > migração > --fix grava o hash do símbolo uma vez

### Landing e varredura

**C21** - As 4 gramáticas (`typescript`, `tsx`, `javascript`, `python`) carregam de `web-tree-sitter`, e 10 chamadas simultâneas a frio resolvem com o mesmo resultado (Landing door 1)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > parser > carrega as 4 gramáticas e aguenta chamadas simultâneas a frio

**C22** - Se a gramática falha ao carregar, os dois checks dão `unknown` com o erro no motivo e `hashAnchor` com símbolo devolve `null` (nunca o hash do arquivo inteiro), sem lançar (Landing door 1, AC 13)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > parser > falha ao carregar gramática dá unknown e hash null sem lançar

### Achados do Verifier

**C23** - Em `const a = 1, charge = (x) => x + 1`, mudar `a` não muda o hash de `charge` e mudar o corpo de `charge` muda (AC 12)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > hashAnchor com vários declaradores > mudar um declarador vizinho não muda o hash do símbolo

**C24** - `a.ts#.A`, `a.ts#A.` e `a.ts#A.s.zzz` dão `unknown` com motivo `target inválido`, também quando `A.s` existe (AC 6)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-exists > target sem # ou nome vazio é inválido

**C25** - Em TS, `A.m` dá `fail` quando `A` existe sem `m` e `m` é função top-level; dá `pass` quando `m` é campo com arrow (`m = (x: number): void => {}`) e `fail` para campo sem função (`n = 1`); a assinatura do campo compara como a de um método (AC 2, AC 8)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > symbol-exists > Classe.metodo em TS e Python

**C26** - O aviso de `dubito add` para âncora com símbolo ausente é `a.ts#nada não existe; âncora sem hash` (AC 13)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > add > âncora com símbolo ausente fica sem hash e avisa

### Achados do code review

**C27** - O hash do trecho de um símbolo tira comentários pelos nós `comment` do tree-sitter: Python `a // b` e `a // c` dão hashes diferentes, mudar um `# ...` no fim da linha não muda o hash, o campo privado `#n = 1` em linha própria conta no hash de TS, e o hash sem símbolo segue igual ao `hashText` do arquivo (AC 12, AC 14)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > hash do trecho e comentários > só comentários da linguagem saem do trecho (nós comment, não regex)
**C28** - Com gramática que não carrega, `dubito add --anchor arquivo#símbolo` grava a âncora sem hash (nunca o hash do arquivo inteiro), enquanto a âncora sem símbolo segue com o hash do arquivo (AC 13, AC 14)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > add com gramática indisponível > não grava hash de arquivo inteiro na âncora com símbolo
**C29** - Âncora antiga com símbolo ausente (typo ou removido) e hash do arquivo inteiro ainda igual ao gravado conta como mudada (`hashChanged = true`); o fallback só vale com o símbolo existente (AC 15, AC 13)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > migração > símbolo ausente não herda o hash antigo do arquivo
**C30** - Se `Parser.init()` falha, a falha não fica guardada e a chamada seguinte tenta de novo e funciona (Landing door 1)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > carregador de gramáticas > falha de Parser.init não fica guardada e a próxima chamada tenta de novo
**C31** - A falha tardia de um carregador substituído por `setLanguageLoader` não apaga a entrada do cache do carregador novo (Landing door 1)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > carregador de gramáticas > falha tardia de um carregador antigo não apaga o cache do carregador novo

**C32** - Em TS, `declare function`, `export declare function`, `declare class/interface/type/enum/const`, `namespace N`/`declare module M` (só com nome identificador simples; nome composto como `namespace A.B` ou string como `declare module "x"` fica fora e dá `unknown`, C54) com membros `N.f` (função, classe ou const, com ou sem `export`) e método `abstract m()` (`A.m`, com assinatura) são reconhecidos: `symbol-exists` dá `pass` e `symbol-signature` compara (AC 1, AC 2, AC 8)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > declarações ambient, namespace e abstract > reconhece declare, export declare, namespace e abstract
**C33** - A assinatura inclui os parâmetros de tipo como escritos antes dos params (`<T extends X>(a: T) => T`) em função, método, arrow (inclusive `.tsx` `<T,>`) e function expression; sem eles dá `fail`; Python `def p[T]` idem (AC 8)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > assinatura com genéricos, accessors, async e normalização > inclui os parâmetros de tipo como escritos
**C34** - Getter e setter (`get m()`, `set m(v)`, `static get`) dão `pass` em `symbol-exists` e `unknown` (não chamável) em `symbol-signature`; Python `@property` segue como método (AC 8, AC 11)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > assinatura com genéricos, accessors, async e normalização > getter e setter não são chamáveis mas existem
**C35** - `def`/`class` dentro de `if`/`else`/`try`/`except`/`finally`/`with` de topo em Python, e função/const em `if`/`try` de topo em TS, são encontradas; dentro de função continuam não encontradas e o símbolo ausente segue `fail` (AC 1)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > assinatura com genéricos, accessors, async e normalização > encontra def/class em if, try e with de topo
**C36** - A comparação de assinatura mantém um espaço entre dois tokens de palavra: `readonly string[]` difere de `readonlystring[]` e `keyof T` de `keyofT`, enquanto espaços em volta de pontuação e vírgula final antes de `)` ou `>` seguem ignorados (AC 8)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > assinatura com genéricos, accessors, async e normalização > normaliza espaço só entre tokens de palavra e descarta async
**C37** - `async` segue fora da assinatura: `async function`, `async` arrow e `async def` comparam sem a palavra `async` (AC 8)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > assinatura com genéricos, accessors, async e normalização > normaliza espaço só entre tokens de palavra e descarta async

### Achados da revisão de segurança

**C38** - `resolveInside(root, rel)` devolve o caminho absoluto para caminho dentro da raiz (também arquivo ainda ausente) e `null` para caminho absoluto, `..` que escapa, e symlink de arquivo ou de diretório que sai da raiz; `globInside` devolve `null` para padrão com segmento `..` ou absoluto (confinamento)
Proof: run unit | ✓ packages/verify/src/confine.test.ts > resolveInside > aceita dentro da raiz e recusa absoluto, .. e symlink que sai
**C39** - `symbol-exists` e `symbol-signature` com `target` fora da raiz dão `unknown` com motivo `caminho fora do repositório`, e `hashAnchor` (com e sem símbolo) devolve `null`, sem ler o arquivo de fora (confinamento)
Proof: run unit | ✓ packages/verify/src/confine.test.ts > caminhos do frontmatter ficam dentro da raiz > symbol-exists, symbol-signature e hashAnchor recusam caminho fora
**C40** - `grep`, `json-path` e `path-exists` com caminho ou glob fora da raiz dão `unknown` com motivo `caminho fora do repositório`; dentro da raiz seguem decidindo; o glob não segue symlink (arquivo ou diretório) para fora (confinamento)
Proof: run unit | ✓ packages/verify/src/confine.test.ts > caminhos do frontmatter ficam dentro da raiz > grep, json-path e path-exists dão unknown fora da raiz
Proof: run unit | ✓ packages/verify/src/confine.test.ts > caminhos do frontmatter ficam dentro da raiz > grep e path-exists não seguem symlink para fora
**C41** - `data` com glob fora da raiz dá `unknown` com motivo `caminho fora do repositório`, e `hashSource` devolve `null` para glob fora da raiz ou que só alcança symlink para fora (confinamento)
Proof: run unit | ✓ packages/verify/src/confine.test.ts > caminhos do frontmatter ficam dentro da raiz > data e hashSource recusam glob fora da raiz

**C42** - Arquivo acima de `MAX_FILE_BYTES` (2 MiB) dá `unknown` com motivo `arquivo grande demais para o parse` em `symbol-exists` e `symbol-signature` (TS e Python) e `null` em `hashAnchor`, sem ler nem parsear; um arquivo de exatamente 2 MiB ainda é lido (DoS)
Proof: run unit | ✓ packages/verify/src/confine.test.ts > limites de tamanho e de tempo do parse > arquivo acima de 2 MiB dá unknown nos checks symbol e null em hashAnchor, sem parse
**C43** - Parse que passa do tempo máximo (2 s, `setParseTimeout` nos testes) é cancelado: os dois checks dão `unknown` com motivo `tempo de parse excedido` e `hashAnchor` devolve `null`; voltando ao padrão o mesmo arquivo decide (DoS)
Proof: run unit | ✓ packages/verify/src/confine.test.ts > limites de tamanho e de tempo do parse > parse que passa do tempo dá unknown nos checks e null em hashAnchor

**C44** - `grep` dá `unknown` com motivo `padrão inválido ou grande demais` para padrão com mais de 200 caracteres, regex inválida e quantificador aninhado óbvio (`(a+)+`, `(a*)*`, `(a+)*`, `(x|a+){2,}`, `((a+))+`, `(?:a+)+`); padrões comuns (`: number`, `(foo|bar)+`, `\(a\+\)\+`, `[+*]+`) e de exatamente 200 caracteres seguem aceitos (ReDoS, mitigação; afinado em C55)
Proof: run unit | ✓ packages/verify/src/grep.test.ts > grep contra ReDoS (mitigação) > rejeita quantificador aninhado óbvio e padrão longo, mas aceita padrões comuns
**C45** - `grep` pula arquivo acima de 2 MiB e diz no motivo `N arquivo(s) acima de 2 MiB pulados`, tanto em `fail` quanto em `pass` (ReDoS, mitigação)
Proof: run unit | ✓ packages/verify/src/grep.test.ts > grep contra ReDoS (mitigação) > pula arquivo acima de 2 MiB e avisa no motivo

**C46** - A assinatura encontrada ecoada no motivo de `symbol-signature` é truncada a 200 caracteres, terminando em `…` (vazamento em motivos)
Proof: run unit | ✓ packages/verify/src/reasons.test.ts > motivos não vazam conteúdo nem caminhos > a assinatura ecoada em symbol-signature é truncada a 200 caracteres
**C47** - O erro de gramática no motivo troca a raiz do pacote por `<pkg>`, remove os outros caminhos absolutos e fica em até 200 caracteres (vazamento em motivos)
Proof: run unit | ✓ packages/verify/src/reasons.test.ts > motivos não vazam conteúdo nem caminhos > erro de gramática sai sem caminho absoluto, com <pkg> no lugar da raiz do pacote, em até 200 caracteres
**C48** - O valor lido que `json-path` ecoa no motivo é truncado a 200 caracteres, terminando em `…` (vazamento em motivos)
Proof: run unit | ✓ packages/verify/src/reasons.test.ts > motivos não vazam conteúdo nem caminhos > json-path trunca o valor lido a 200 caracteres

**C49** - `web-tree-sitter`, `tree-sitter-typescript`, `tree-sitter-javascript` e `tree-sitter-python` estão em versão exata (sem `^` nem `~`) em `packages/verify/package.json`, e `pnpm install --frozen-lockfile` passa (cadeia de suprimentos)
Proof: run unit | ✓ packages/verify/src/deps.test.ts > dependências de parse > web-tree-sitter e as gramáticas estão fixadas em versão exata

**C50** - `hashAnchorDetailed` devolve `{hash}` quando calcula, `{hash: null}` sem motivo para arquivo ou símbolo ausente, e `{hash: null, reason}` para caminho fora da raiz e arquivo grande demais; `hashAnchor` segue com a mesma assinatura e o mesmo retorno (aviso do add)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > aviso do add por motivo > hashAnchorDetailed dá hash, ausência sem motivo e falha com motivo; hashAnchor segue igual
**C51** - `dubito add` mantém `a.ts#nada não existe; âncora sem hash` para símbolo ausente e avisa `a.ts#f: não foi possível calcular o hash (<motivo>); âncora sem hash` para arquivo grande demais, caminho fora da raiz e gramática que falha (aviso do add)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > aviso do add por motivo > símbolo ausente mantém o texto antigo; falha de gramática, tamanho e caminho citam o motivo

### Achados do segundo Verifier

**C52** - Sem `symbol` ou em extensão não suportada, `hashAnchor` devolve o hash do arquivo inteiro (`hashText`) mesmo acima de 2 MiB; com `symbol` em linguagem suportada acima de 2 MiB devolve `null` com o motivo `arquivo grande demais para o parse` (AC 14)
Proof: run unit | ✓ packages/verify/src/confine.test.ts > AC 14: hash sem símbolo não tem limite de tamanho > arquivo acima de 2 MiB sem símbolo ou em extensão não suportada dá o hash do arquivo inteiro; com símbolo dá null com motivo
**C53** - Symlink de arquivo cujo destino real fica dentro da raiz é aceito por `path-exists`, `grep` (`present` e `absent` corretos) e `hashSource`; com destino fora da raiz é descartado; symlink quebrado não lança exceção (confinamento, achado do segundo Verifier)
Proof: run unit | ✓ packages/verify/src/confine.test.ts > symlink de arquivo para dentro da raiz > é aceito por path-exists, grep e hashSource; para fora é descartado; quebrado não lança
**C54** - Com `namespace A.B { }` ou `declare module "x" { }` no topo e o símbolo não achado, `symbol-exists` e `symbol-signature` dão `unknown` com `forma não suportada: namespace composto ou módulo com nome em string` e `hashAnchorDetailed` dá `{hash: null, reason}`; símbolo achado normalmente não muda e arquivo sem essas formas segue dando `fail` (AC 1, AC 11, AC 13)
Proof: run unit | ✓ packages/verify/src/symbol.test.ts > namespace composto e módulo com nome em string > dão unknown (não fail) quando o símbolo não é achado, e o hash é null com o motivo; símbolo achado não muda
**C55** - A heurística do `grep` aceita o grupo repetido que termina em separador literal obrigatório (`(\d+\.)+\d+`, `(\d+,)*\d+`, `(?:\w+-)+\w+`, `(a+b)+`, `(a+)?b`) e barra com `unknown` o que termina em quantificador ilimitado ou opcional (`(a+)+$`, `(a*)*`, `(\w+\s?)+$`, `(\w+\s*)+x`, `(a|b+){2,}`, `(a+b?)*`, `((a+))+`, `(?:a+)+`) (ReDoS, mitigação)
Proof: run unit | ✓ packages/verify/src/grep.test.ts > grep contra ReDoS (mitigação) > aceita grupo repetido com separador literal obrigatório e barra o que o separador opcional deixa perigoso
**C56** - Em Python o hash do símbolo preserva as quebras de linha e a indentação inicial: mover um `return` para fora do `if` (mesmos tokens) muda o hash, enquanto reformatar espaços internos, comentar ou deixar linha só de comentário não muda; TS/JS segue sem depender de indentação (AC 12)
Proof: run unit | ✓ packages/verify/src/symbolHash.test.ts > hash do trecho e comentários > Python: a indentação conta (mover return para fora do if muda o hash); espaço interno e comentário não

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| formas top-level, AC 1 (11) | TS `function` C1 · `class` C1 · `const` arrow C1 · `interface` C1 · `type` C1 · `enum` C1 · `export default function` C1 · JS `function` C1 · JS function expression C1 · Py `def` C1 · Py `class` C1 | - |
| falsos positivos, AC 1 (3) | comentário C2 · string C2 · variável local C2 | - |
| `Classe.metodo`, AC 2 (3) | TS C3 · Python C3 · fora da classe C3 | - |
| extensões, AC 5 (11) | `.ts` C6 · `.tsx` C6 · `.mts` C6 · `.cts` C6 · `.js` C6 · `.jsx` C6 · `.mjs` C6 · `.cjs` C6 · `.py` C6 · `.go` C6 · `.rb` C6 | - |
| resultados de `symbol-exists` (3) | pass C1 · fail C2 C4 · unknown C6 C7 C22 | - |
| exemplos de assinatura, AC 8 (6) | TS com espaços C9 · TS sem espaços C9 · `amount: number` C9 · `self` C11 · `(a, b=1)` C11 · `-> None` C11 | - |
| unknown de `symbol-signature`, AC 11 (5) | sem `expect` C14 · classe C14 · `interface`/`type` C14 · `const X = 1` C14 · `.go` C14 | - |
| exemplos do hash, AC 12 (3) | outra função C15 · reformatar C15 · corpo C15 | - |
| leitores de `hashAnchor` (4) | `verifyMemory` C19 · `refreshVerified` C20 · `dubito add` C17 · `judgeSuspects` C18 (mesma função, nada de específico ao LLM) | - |
| leitores do achado do Verifier (4) | multi-declarador C23 · nome inválido C24 · campo arrow C25 · aviso do add C26 | - |
| comentários no trecho, AC 12 e 14 (4) | `//` de Python C27 · `#` no fim da linha C27 · campo privado `#n` C27 · arquivo inteiro inalterado C27 | - |
| gramática indisponível, AC 13 e 14 (2) | com símbolo C22 C28 · sem símbolo C28 | - |
| achados B do code review (6) | ambient/namespace/abstract C32 · genéricos C33 · accessors C34 · escopo condicional C35 · espaço entre palavras C36 · `async` C37 | - |
| fallback de migração, AC 15 (2) | símbolo existe C19 · símbolo ausente C29 | - |
| carregamento da gramática, door 1 (2) | `Parser.init` rejeitado C30 · cache novo preservado C31 | - |
| confinamento de caminho (8) | helper C38 · symbol-exists C39 · symbol-signature C39 · hashAnchor C39 · grep C40 · json-path C40 · path-exists C40 · data/hashSource C41 | - |
| limites do parse (2) | tamanho C42 · tempo C43 | - |
| mitigação de ReDoS no grep (2) | padrão e aninhamento C44 · arquivo grande C45 | - |
| trechos ecoados em motivos (3) | assinatura C46 · erro de gramática C47 · valor do json-path C48 | - |
| dependências fixadas (4) | `web-tree-sitter` C49 · `tree-sitter-typescript` C49 · `tree-sitter-javascript` C49 · `tree-sitter-python` C49 | - |
| aviso do `dubito add` (4) | símbolo ausente C51 · falha de gramática C51 · tamanho C51 · caminho C51 (API `hashAnchorDetailed` C50) | - |
| Landing doors (2) | door 1 C21 C22 C30 C31 · door 2 C15 C16 C18 | - |
| gramáticas (4) | `typescript` C21 · `tsx` C21 · `javascript` C21 · `python` C21 | - |
| AC 14 acima de 2 MiB (3) | sem símbolo C52 · extensão não suportada C52 · com símbolo C52 | - |
| symlinks de arquivo (3) | interno C53 · para fora C53 · quebrado C53 | - |
| forma não suportada (4) | namespace composto C54 · módulo string C54 · símbolo achado inalterado C54 · arquivo sem a forma segue fail C54 | - |
| heurística de ReDoS afinada (2) | aceitos com separador C55 · barrados sem separador obrigatório C55 | - |
| indentação no hash Python (3) | mover return C56 · espaço e comentário C56 · TS/JS inalterado C56 | - |

## Swept

- validation: C6, C7
- failure modes: C8, C22
- idempotency: C20
- authorization: C38-C41 (caminhos do frontmatter confinados à raiz do repo)
- concurrency: C21
- data lifecycle: C19, C20 (migração na leitura, sem backfill)
- dependency failure: C22
- state transitions: C19 (memória antiga não vira `suspect`), C5
- observability: C4, C12, C22 (motivo em todo `fail`/`unknown`); n/a métricas - o verify não emite métricas

## Handoff

- **Settled mid-build:** none
- **Dispatched:** Verifier at `c123275` - returned (4 achados, fechados em 127009f, 5674916, 4dec7e0); Verifier 2 (fresh, revisa os agentes A, B e C: 2428f3b..916feec) at `HEAD` desta linha, returned (6 achados; corrigidos em 088ebe8..bc15ae6 e AD-003; reverificação C52-C56 sem achados novos)
- **Boundary:** C1-C22 closed at `c123275` (proofs.md: 24 pass, 0 fail; tree dirty só pelo `Cargo.lock` não rastreado que já existia antes)
- **Abandoned:** `onlyBuiltDependencies` da door 1 - trocado por `neverBuiltDependencies` (Landing 1a)
