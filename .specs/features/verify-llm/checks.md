# verify --llm checks

Build: `pnpm typecheck`
Run unit: `pnpm vitest run packages/verify/src/llm.test.ts packages/cli/src/verify.test.ts --reporter=verbose`
Plan: `.specs/features/verify-llm/plan.md`

20 checks in 3 slices · 0 one-way doors · 0 open, of which 0 block

## Checks

### S1 - o LLM decide as memórias suspect

**C1** - Memória com `next = suspect` e âncora `path` gera exatamente 1 chamada ao LLM; memória `active` com check pass gera 0 (AC 1)
Proof: run unit | ✓ packages/verify/src/llm.test.ts > seleção > suspect com âncora path chama 1 vez e active com pass chama 0

**C2** - Memória que já estava `suspect` e cujo hash não mudou é julgada (AC 1)
Proof: run unit | ✓ packages/verify/src/llm.test.ts > seleção > suspect antiga sem mudança também é julgada

**C3** - O prompt contém o corpo da memória, o código atual da âncora e o `git diff <verified.commit> -- <path>`; sem `verified` não contém diff (AC 2)
Proof: run unit | ✓ packages/verify/src/llm.test.ts > prompt > corpo, código atual e git diff desde verified.commit
Proof: run unit | ✓ packages/verify/src/llm.test.ts > prompt > sem verified não há diff

**C4** - Um token `sk-ant-...` na âncora aparece como `[REDACTED]` no prompt e não literal (AC 2)
Proof: run unit | ✓ packages/verify/src/llm.test.ts > prompt > segredo na âncora sai redigido

**C5** - `still-true` → `status: active`, hash da âncora e de `data` iguais aos atuais, `verified.by: llm` e `verified.commit` = `HEAD` (AC 3)
Proof: run unit | ✓ packages/verify/src/llm.test.ts > veredictos > still-true volta a active com hashes e verified atualizados

**C6** - `false` → `status: stale` e a linha impressa contém o motivo do LLM (AC 4)
Proof: run unit | ✓ packages/verify/src/llm.test.ts > veredictos > false vira stale com o motivo
Proof: run unit | ✓ packages/cli/src/verify.test.ts > verify --llm > imprime veredicto e motivo

**C7** - `rewrite` com `text` → corpo = `text`, `status: active`, hashes atualizados, `verified.by: llm` (AC 5)
Proof: run unit | ✓ packages/verify/src/llm.test.ts > veredictos > rewrite troca o corpo e volta a active

**C8** - Resposta inválida (não JSON, verdict desconhecido, rewrite sem text, rewrite com text vazio) mantém `suspect` com aviso; JSON válido em cerca markdown é aceito (AC 6)
Proof: run unit | ✓ packages/verify/src/llm.test.ts > veredictos > respostas inválidas mantêm suspect e cerca markdown é aceita

**C9** - Memória suspect sem âncora `path` não chama o LLM e continua `suspect` (AC 7)
Proof: run unit | ✓ packages/verify/src/llm.test.ts > seleção > sem âncora path não chama o LLM

### S2 - nada é gravado sem --fix

**C10** - Sem `--fix`, stdout contém o diff unificado (`---`/`+++` do arquivo, `-status: suspect`, `+status: active`) e os bytes de `.memory/` não mudam (AC 8)
Proof: run unit | ✓ packages/cli/src/verify.test.ts > verify --llm > sem --fix imprime diff e não grava

**C11** - Com `--fix`, o arquivo da memória em `.memory/` passa a ter o status e o corpo propostos (AC 9)
Proof: run unit | ✓ packages/cli/src/verify.test.ts > verify --llm > com --fix grava a memória proposta

### S3 - falhas não derrubam o verify

**C12** - `--llm` sem provider e sem `AI_MEMORY_LLM` sai com código 2, mensagem cita `AI_MEMORY_LLM` e nenhuma memória é verificada (AC 10)
Proof: run unit | ✓ packages/cli/src/verify.test.ts > verify --llm > sem LLM configurado sai com 2 antes de verificar

**C13** - Erro do LLM numa memória: ela fica `suspect` com aviso, a outra é julgada, exit code 0 (AC 11)
Proof: run unit | ✓ packages/cli/src/verify.test.ts > verify --llm > erro do LLM numa memória não impede as outras e sai com 0

**C14** - Veredicto `false` faz o comando sair com código 1 (AC 12)
Proof: run unit | ✓ packages/cli/src/verify.test.ts > verify --llm > veredicto false sai com 1

### Achados do Verifier

**C15** - Um token `sk-ant-...` que começa antes do corte de 8000 caracteres e termina depois dele não aparece, nem em parte, no prompt (AC 2)
Proof: run unit | ✓ packages/verify/src/llm.test.ts > prompt > segredo partido no limite do corte sai redigido

**C16** - Com `--fix`, `.memory/.index.json` contém a memória que o LLM devolveu a `active`, com o texto reescrito (plan, Changes underneath: readers)
Proof: run unit | ✓ packages/cli/src/verify.test.ts > verify --llm > com --fix o índice inclui a memória resgatada com o texto novo

**C17** - JSON válido seguido ou precedido de texto com chaves é aceito como veredicto (AC 6)
Proof: run unit | ✓ packages/verify/src/llm.test.ts > parse > JSON válido seguido de texto com chaves é aceito

**C18** - O diff unificado lista `-` antes de `+`, devolve `""` para textos iguais e usa `@@ -0,0 +1,n @@` para arquivo novo (AC 8)
Proof: run unit | ✓ packages/verify/src/llm.test.ts > diff > diff unificado marca linhas removidas, adicionadas e mantidas

**C19** - Resposta inválida imprime `llm: <id>: resposta inválida do LLM; segue suspect` e nenhuma linha de veredicto (AC 6)
Proof: run unit | ✓ packages/cli/src/verify.test.ts > verify --llm > resposta inválida imprime aviso e segue suspect

**C20** - Cada arquivo entra no prompt com no máximo 8000 caracteres seguidos de `[…]`, e uma âncora cujo arquivo sumiu aparece como `arquivo <path>: não existe mais` (AC 2)
Proof: run unit | ✓ packages/verify/src/llm.test.ts > prompt > arquivo longo é cortado em 8000 caracteres e âncora removida é avisada

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `ai-memory verify --llm` exit codes (3) | `0` C13 · `1` C14 · `2` C12 | - |
| veredictos (3) | `still-true` C5 · `false` C6 · `rewrite` C7 | - |
| respostas inválidas, AC 6 (5 examples) | não JSON C8 · verdict desconhecido C8 · rewrite sem text C8 · rewrite text vazio C8 · cerca markdown aceita C8 | - |
| seleção, AC 1 + 7 (4 examples) | suspect nova C1 · active com pass C1 · suspect antiga C2 · sem âncora path C9 | - |
| conteúdo do prompt, AC 2 (4) | corpo C3 · código atual C3 · diff com verified C3 · sem diff sem verified C3 · redaction C4 | - |
| campos atualizados ao aplicar (4) | status C5 C6 C7 · anchors[].hash C5 C7 · checks[].hash C5 · verified C5 C7 | - |
| modo de saída (2) | sem --fix C10 · --fix C11 | - |

## Swept

- validation: C8
- failure modes: C13
- idempotency: n/a - aplicar o mesmo veredicto duas vezes grava o mesmo arquivo; não há efeito acumulado
- authorization: n/a - CLI local, quem roda já tem acesso ao repo; a chave do provedor vem do ambiente, como no ingest
- concurrency: n/a - o comando julga as memórias em sequência e grava cada arquivo uma vez
- data lifecycle: C11
- dependency failure: C12, C13
- state transitions: C5, C6, C7, C8, C9
- observability: C6, C8, C13 - veredicto, motivo e avisos vão para o terminal

## Handoff

- **Settled mid-build:** none
- **Dispatched:** Verifier at `7a53ea8` (range c01ebd0..7a53ea8) - returned FAIL, 6 findings, closed by 3439ed7 and 67617a7
- **Boundary:** none
- **Abandoned:** none
