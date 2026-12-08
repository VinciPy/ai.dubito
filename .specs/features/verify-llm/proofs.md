# verify-llm proofs

**HEAD**: e23a60f
**Tree**: clean
**Shell**: /bin/sh
**Result**: 23 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run unit / ✓ packages/verify/src/llm.test.ts > seleção > suspect com âncora path chama 1 vez e active com pass` | pass |
| C2 | `run unit / ✓ packages/verify/src/llm.test.ts > seleção > suspect antiga sem mudança também é julgada` | pass |
| C3 | `run unit / ✓ packages/verify/src/llm.test.ts > prompt > corpo, código atual e git diff desde verified.commit` | pass |
| C3 | `run unit / ✓ packages/verify/src/llm.test.ts > prompt > sem verified não há diff` | pass |
| C4 | `run unit / ✓ packages/verify/src/llm.test.ts > prompt > segredo na âncora sai redigido` | pass |
| C5 | `run unit / ✓ packages/verify/src/llm.test.ts > veredictos > still-true volta a active com hashes e verified at` | pass |
| C6 | `run unit / ✓ packages/verify/src/llm.test.ts > veredictos > false vira stale com o motivo` | pass |
| C6 | `run unit / ✓ packages/cli/src/verify.test.ts > verify --llm > imprime veredicto e motivo` | pass |
| C7 | `run unit / ✓ packages/verify/src/llm.test.ts > veredictos > rewrite troca o corpo e volta a active` | pass |
| C8 | `run unit / ✓ packages/verify/src/llm.test.ts > veredictos > respostas inválidas mantêm suspect e cerca markdow` | pass |
| C9 | `run unit / ✓ packages/verify/src/llm.test.ts > seleção > sem âncora path não chama o LLM` | pass |
| C10 | `run unit / ✓ packages/cli/src/verify.test.ts > verify --llm > sem --fix imprime diff e não grava` | pass |
| C11 | `run unit / ✓ packages/cli/src/verify.test.ts > verify --llm > com --fix grava a memória proposta` | pass |
| C12 | `run unit / ✓ packages/cli/src/verify.test.ts > verify --llm > sem LLM configurado sai com 2 antes de verificar` | pass |
| C13 | `run unit / ✓ packages/cli/src/verify.test.ts > verify --llm > erro do LLM numa memória não impede as outras e ` | pass |
| C14 | `run unit / ✓ packages/cli/src/verify.test.ts > verify --llm > veredicto false sai com 1` | pass |
| C15 | `run unit / ✓ packages/verify/src/llm.test.ts > prompt > segredo partido no limite do corte sai redigido` | pass |
| C16 | `run unit / ✓ packages/cli/src/verify.test.ts > verify --llm > com --fix o índice inclui a memória resgatada co` | pass |
| C17 | `run unit / ✓ packages/verify/src/llm.test.ts > parse > JSON válido seguido de texto com chaves é aceito` | pass |
| C18 | `run unit / ✓ packages/verify/src/llm.test.ts > diff > diff unificado marca linhas removidas, adicionadas e man` | pass |
| C19 | `run unit / ✓ packages/cli/src/verify.test.ts > verify --llm > resposta inválida imprime aviso e segue suspect` | pass |
| C20 | `run unit / ✓ packages/verify/src/llm.test.ts > prompt > arquivo longo é cortado em 8000 caracteres e âncora re` | pass |
| Build | `pnpm typecheck` | pass |

## Output

`Run unit` - exit 0

```
 ✓ packages/cli/src/verify.test.ts > verify --llm > com --fix o índice inclui a memória resgatada com o texto novo
 ✓ packages/verify/src/llm.test.ts > prompt > segredo na âncora sai redigido
 ✓ packages/cli/src/verify.test.ts > verify --llm > resposta inválida imprime aviso e segue suspect
 ✓ packages/cli/src/verify.test.ts > verify --llm > veredicto false sai com 1
 ✓ packages/verify/src/llm.test.ts > veredictos > still-true volta a active com hashes e verified atualizados
 ✓ packages/verify/src/llm.test.ts > veredictos > false vira stale com o motivo
 ✓ packages/verify/src/llm.test.ts > veredictos > rewrite troca o corpo e volta a active
 ✓ packages/verify/src/llm.test.ts > veredictos > respostas inválidas mantêm suspect e cerca markdown é aceita
 ✓ packages/verify/src/llm.test.ts > parse > JSON válido seguido de texto com chaves é aceito
 ✓ packages/verify/src/llm.test.ts > diff > diff unificado marca linhas removidas, adicionadas e mantidas

 Test Files  2 passed (2)
      Tests  22 passed (22)
   Start at  21:49:54
   Duration  1.14s (transform 373ms, setup 0ms, collect 827ms, tests 551ms, environment 0ms, prepare 201ms)
```
