# verify-fix-anchor-hash proofs

**HEAD**: 3a0fc4d
**Tree**: clean
**Shell**: /bin/sh
**Result**: 5 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run unit / ✓ packages/verify/src/cascade.test.ts > refreshVerified > pass com âncora mudada grava hash e verif` | pass |
| C2 | `run unit / ✓ packages/verify/src/cascade.test.ts > refreshVerified > fail, sem pass ou hash igual não mudam na` | pass |
| C3 | `run unit / ✓ packages/cli/src/verify.test.ts > verify --fix > grava hash de âncora confirmado e a próxima exec` | pass |
| C4 | `run unit / ✓ packages/verify/src/cascade.test.ts > refreshVerified > âncora sem hash não é regravada` | pass |
| Build | `pnpm typecheck` | pass |

## Output

`Run unit` - exit 0

```
 ✓ packages/verify/src/cascade.test.ts > refreshVerified > âncora sem hash não é regravada
 ✓ packages/cli/src/verify.test.ts > verify --llm > imprime veredicto e motivo
 ✓ packages/cli/src/verify.test.ts > verify --llm > sem --fix imprime diff e não grava
 ✓ packages/cli/src/verify.test.ts > verify --llm > com --fix grava a memória proposta
 ✓ packages/cli/src/verify.test.ts > verify --llm > sem LLM configurado sai com 2 antes de verificar
 ✓ packages/cli/src/verify.test.ts > verify --llm > erro do LLM numa memória não impede as outras e sai com 0
 ✓ packages/cli/src/verify.test.ts > verify --llm > com --fix o índice inclui a memória resgatada com o texto novo
 ✓ packages/cli/src/verify.test.ts > verify --llm > resposta inválida imprime aviso e segue suspect
 ✓ packages/cli/src/verify.test.ts > verify --llm > veredicto false sai com 1
 ✓ packages/cli/src/verify.test.ts > verify --fix > grava hash de âncora confirmado e a próxima execução fica limpa

 Test Files  2 passed (2)
      Tests  15 passed (15)
   Start at  09:29:44
   Duration  881ms (transform 275ms, setup 0ms, collect 656ms, tests 218ms, environment 0ms, prepare 163ms)
```
