# verify --llm verification

**Verdict**: PASS
**Proofs**: `proofs.md` at 7a53ea8
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `llm.test.ts` `suspect com âncora path chama 1 vez e active com pass chama 0` | yes |
| C2 | `llm.test.ts` `suspect antiga sem mudança também é julgada` | yes |
| C3 | `llm.test.ts` `corpo, código atual e git diff desde verified.commit` / `sem verified não há diff` | yes |
| C4 | `llm.test.ts` `segredo na âncora sai redigido` | yes - only for a short file; a token at the 8000-char clip boundary leaks (see Findings) |
| C5 | `llm.test.ts` `still-true volta a active com hashes e verified atualizados` | yes - `verified.at` (today) not asserted |
| C6 | `llm.test.ts` `false vira stale com o motivo` + `verify.test.ts` `imprime veredicto e motivo` | yes |
| C7 | `llm.test.ts` `rewrite troca o corpo e volta a active` | yes - `data` check hash and `verified.commit` not asserted for rewrite |
| C8 | `llm.test.ts` `respostas inválidas mantêm suspect e cerca markdown é aceita` | yes - warning asserted on the `LlmJudgement`, not on printed output |
| C9 | `llm.test.ts` `sem âncora path não chama o LLM` | yes - `m.meta.status` assertion is trivial (input object); the zero calls/zero outputs carry the claim |
| C10 | `verify.test.ts` `sem --fix imprime diff e não grava` | yes |
| C11 | `verify.test.ts` `com --fix grava a memória proposta` | yes |
| C12 | `verify.test.ts` `sem LLM configurado sai com 2 antes de verificar` | yes |
| C13 | `verify.test.ts` `erro do LLM numa memória não impede as outras e sai com 0` | yes |
| C14 | `verify.test.ts` `veredicto false sai com 1` | yes |
| C15 | `llm.test.ts` `segredo partido no limite do corte sai redigido` | yes - same layout leaked `sk-ant-api03-bbbbbbb` at 7a53ea8 |
| C16 | `verify.test.ts` `com --fix o índice inclui a memória resgatada com o texto novo` | yes - asserts the rescued id and the rewritten text in `.index.json` |
| C17 | `llm.test.ts` `JSON válido seguido de texto com chaves é aceito` | yes - covers braces after and before; see Findings for a parseable non-verdict object before |
| C18 | `llm.test.ts` `diff unificado marca linhas removidas, adicionadas e mantidas` | yes - exact `toBe` on order, equal-text and new-file header |
| C19 | `verify.test.ts` `resposta inválida imprime aviso e segue suspect` | yes |
| C20 | `llm.test.ts` `arquivo longo é cortado em 8000 caracteres e âncora removida é avisada` | yes - asserts 8000 + `[…]`, not 8001, and the removed-anchor line |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| Secret split by the clip is sent to the LLM unredacted (AC 2) | `llm.ts` `buildJudgePrompt` clips each file to 8000 chars before `redact`; throwaway test with a 7980-char file + `sk-ant-api03-` + 40 chars: prompt ends `...sk-ant-api03-bbbbbbb\n[…]`, not `[REDACTED]` | redact the full text before `clip`, and add a check with a token at the boundary | 3439ed7 - C15 |
| After `--fix`, `.memory/` index is built from pre-judgement memories, so a memory rescued by the LLM (suspect -> active) or rewritten stays out of the index until the next run; contradicts plan "readers" row | `commands.ts` `verifyCmd`: `writeIndex(root, all)` uses `all` loaded before judging; `buildIndex` filters `status === "active"` and uses `m.body` (`memindex.ts:30-32`) | build the index from the proposed memories when `--fix` writes them; add a check that the index contains the rescued memory | 67617a7 - C16 |
| Valid JSON followed by prose containing `}` is rejected as invalid | `parseVerdict` slices first `{` to last `}`; throwaway: `'{"verdict":"still-true","reason":"ok"}\nNota: veja {x}'` -> `null` | parse the first balanced object (or try progressively) | 3439ed7 - C17 |
| `unifiedDiff` (diff.ts) has no check of its own; only exercised via C10's `contains` asserts. Hunk header uses `-1,1` for an empty old file (`unifiedDiff("p","","a\n")` -> `@@ -1,1 +1,1 @@` with a `-` blank line) | throwaway run at HEAD | add unit tests for diff.ts incl. empty/new file | 3439ed7 - C18 (também corrige a ordem `-`/`+`, que o teste novo pegou) |
| Rules in the diff no check names: 8000-char clip (`MAX_FILE_CHARS`), "arquivo X: não existe mais" for a deleted anchor, `verified.commit = "unknown"` fallback, `--base` now runs git with `cwd: root`, `--fix` path for failed/invalid judgements falls back to the deterministic write | `llm.ts`, `commands.ts` | add checks or record as out of scope | a47251a - C20 cobre o corte de 8000 e a âncora removida; `unknown` sem git, `cwd` do `--base` e o fallback determinístico do `--fix` ficam como robustez sem regra de produto |
| Looser assertions: C5 omits `verified.at`; C7 omits data hash and `verified.commit`; C8 does not assert the printed warning at CLI level (AC 6 says "imprimir um aviso") | tests cited in the Checks table | assert those fields / the `llm: ... resposta inválida` stderr line | 3439ed7 - C5 assere `verified` inteiro, C7 assere hash de `data` e commit; 67617a7 - C19 assere o aviso impresso |
| `parseVerdict` gives up on the first object that parses as JSON but is not a verdict, so `'{} {"verdict":"still-true","reason":"ok"}'` or a JSON example ahead of the answer gives `null` (memory stays suspect) | `llm.ts` `parseVerdict`: `return r.success ? r.data : null` inside the loop | `continue` when the schema fails, return `null` only after the loop ends; add the case to C17 | ee27a43 - C17 |
