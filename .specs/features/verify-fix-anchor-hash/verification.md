# verify --fix anchor hash verification

**Verdict**: PASS
**Proofs**: `proofs.md` at 61fdd7b (file still records HEAD 5a0dfd3)
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `cascade.test.ts` `pass com âncora mudada grava hash e verified` | yes - runs in a git-initialised tmpdir and asserts `commit` equals `git rev-parse HEAD`, plus hash and `at`/`by` |
| C2 | `cascade.test.ts` `fail, sem pass ou hash igual não mudam nada` | yes - fail, no checks, only-`unknown` (missing `data` source, confirmed `unknown` by a throwaway run) and equal hash all assert `false` and unchanged `anchors`/`verified` |
| C3 | `verify.test.ts` `grava hash de âncora confirmado e a próxima execução fica limpa` | yes - hash and `by: deterministic` in the file, second run prints `0 gravadas`; `not.toMatch(/\bm\b\s/)` is a loose check on the printed line |
| C4 | `cascade.test.ts` `âncora sem hash não é regravada` | yes - asserts `false`, anchor unchanged and `verified` undefined; would fail on the 5a0dfd3 code (my throwaway run there returned true) |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| `--fix` stamps a hash and `verified` on memories whose anchor had no hash, although no hash "changed" (`hashChanged` is false) - every passing memory with unhashed anchors gets rewritten once, a rule no check names | throwaway test: anchor `{path: "a.ts"}` without hash + passing `path-exists` -> `hashChanged false`, `refreshVerified` true, `verified` set; `cascade.ts` `h !== a.hash` with `a.hash` undefined | decide the rule: skip anchors with no hash (match `verifyMemory`), or state it in a check and test it | f85ac15 - C4 |
| `verified.commit = HEAD` is never proven; both tests run outside git, so a `headCommit` that always returned `unknown` would pass | C1 asserts `commit: "unknown"`; C3 does not assert `commit` | add a test in a git-initialised tmpdir asserting `commit` equals `git rev-parse HEAD` | f85ac15 - C1 roda num repo git e compara commit com rev-parse HEAD |
| C2 "sem nenhum pass" is proven only with zero checks, not with checks that all return `unknown` (the case that drives `suspect`) | `cascade.test.ts` case 2 `mem({ anchors: [...] })` has no `checks` | add a case with only an `unknown` check (e.g. `command` that cannot run) | f85ac15 - C2 ganhou o caso só com unknown |
| Rules in the diff no check names: `refreshDataHashes` now also stamps `verified`; a pass from a check unrelated to the anchor (e.g. `path-exists` on another file) confirms the anchor hash; pass + `unknown` refreshes although design step 3 says "Todos `pass`"; memories with an LLM `proposed` skip `refreshVerified` | `cascade.ts` `refreshVerified`, `commands.ts` `continue` after `save(proposed)`; throwaway test with symbol anchor + glob anchor + `pass`/`unknown` -> refreshed, symbol hash correct, glob ignored | name these in checks (or accept them in Intent) and cover data-only refresh setting `verified` | f85ac15 - aceito: verified via refreshDataHashes, pass de check não ligado à âncora e mistura pass+unknown seguem a regra de active da cascata (Intent); memória com proposta do LLM já recebe hashes e verified em applyVerdict |
| `proofs.md` was not regenerated after the fix: it records HEAD 5a0dfd3 and has no C4 row, so the gate cannot pass | `proofs.md` header `**HEAD**: 5a0dfd3`; no `C4` row (I ran `cascade.test.ts` at 61fdd7b: 6 passed) | rerun the proofs at HEAD and include C4 | f85ac15 - proofs.md regenerado no HEAD final com C4 |
