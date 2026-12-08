# LESSONS - auto-maintained by scripts/lessons.py

> Machine-owned. Do NOT hand-edit. Changes are overwritten on the next `lessons.py` write.
> Canonical state lives in `.specs/lessons.json`. Edit lessons only via the script.
> promote_threshold=2 distinct features · window_days=45 · quarantine_threshold=2

## Confirmed (load these at Plan/Checks)

Corroborated across multiple features. Safe to apply as guidance.

_none_

## Candidates (under observation - do NOT load as guidance yet)

Seen once or not yet corroborated. Tracked, not trusted.

### L-001 - Redija segredos antes de truncar texto que vai para um LLM; um token partido no corte escapa do regex.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `packages/verify` · harmful: 0
- features: verify-llm
- evidence: C15 (packages/verify)
- last seen: 2026-12-08T00:50:07Z

### L-002 - Depois de gravar memórias, reconstrua o índice a partir do disco, não da lista carregada antes da mudança.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `packages/cli` · harmful: 0
- features: verify-llm
- evidence: C16 (packages/cli)
- last seen: 2026-12-08T00:50:07Z

### L-003 - Ao extrair JSON de resposta de LLM, teste texto com chaves antes e depois e objetos que não casam o schema.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `packages/verify` · harmful: 0
- features: verify-llm
- evidence: C17 (packages/verify)
- last seen: 2026-12-08T00:50:07Z

### L-004 - Todo helper novo (ex.: diff) ganha teste de saída exata; asserts de contains por outro check não pegam ordem nem cabeçalho.
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `packages/verify` · harmful: 0
- features: verify-llm
- evidence: C18 (packages/verify)
- last seen: 2026-12-08T00:50:07Z

### L-005 - Asserte o objeto inteiro (toEqual) quando o critério fixa vários campos; toMatchObject deixa campos sem prova.
- signal: `weak_test` · recurrence: 1 feature(s) · harmful: 0
- features: verify-llm
- evidence: C5
- last seen: 2026-12-08T00:50:07Z

## Quarantined (failed when applied - ignore)

A confirmed lesson that recurred alongside failure. Kept for the maintainer to review.

_none_
