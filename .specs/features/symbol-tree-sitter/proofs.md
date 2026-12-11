# symbol-tree-sitter proofs

**HEAD**: 26c9f1e
**Tree**: dirty - Cargo.lock
**Shell**: /bin/sh
**Result**: 28 pass, 0 fail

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
| C22 | `run unit / ✓ packages/verify/src/symbol.test.ts > parser > falha ao carregar gramática dá unknown sem lançar` | pass |
| C23 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > hashAnchor com vários declaradores > mudar um declarador` | pass |
| C24 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-exists > target sem # ou nome vazio é inválido` | pass |
| C25 | `run unit / ✓ packages/verify/src/symbol.test.ts > symbol-exists > Classe.metodo em TS e Python` | pass |
| C26 | `run unit / ✓ packages/verify/src/symbolHash.test.ts > add > âncora com símbolo ausente fica sem hash e avisa` | pass |
| Build | `pnpm typecheck` | pass |

## Output

`Run unit` - exit 0

```
 ✓ packages/verify/src/symbol.test.ts > parser > carrega as 4 gramáticas e aguenta chamadas simultâneas a frio
 ✓ packages/verify/src/symbol.test.ts > parser > falha ao carregar gramática dá unknown sem lançar
 ✓ packages/verify/src/symbolHash.test.ts > hashAnchor > muda só quando o corpo do símbolo muda
 ✓ packages/verify/src/symbolHash.test.ts > hashAnchor > export não entra no hash e decorator entra
 ✓ packages/verify/src/symbolHash.test.ts > hashAnchor > símbolo ausente devolve null
 ✓ packages/verify/src/symbolHash.test.ts > hashAnchor > sem símbolo ou extensão não suportada usa o arquivo inteiro
 ✓ packages/verify/src/symbolHash.test.ts > add > âncora com símbolo ausente fica sem hash e avisa
 ✓ packages/verify/src/symbolHash.test.ts > migração > hash antigo do arquivo intocado conta como não mudado
 ✓ packages/verify/src/symbolHash.test.ts > migração > --fix grava o hash do símbolo uma vez
 ✓ packages/verify/src/symbolHash.test.ts > hashAnchor com vários declaradores > mudar um declarador vizinho não muda o hash do símbolo

 Test Files  2 passed (2)
      Tests  24 passed (24)
   Start at  20:50:14
   Duration  637ms (transform 212ms, setup 0ms, collect 358ms, tests 232ms, environment 0ms, prepare 110ms)
```
