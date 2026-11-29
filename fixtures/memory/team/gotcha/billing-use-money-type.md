---
id: billing-use-money-type
type: gotcha
scope: team
status: active
confidence: 0.8
anchors:
  - path: src/billing/charge.ts
    symbol: charge
  - glob: src/billing/**
checks:
  - kind: grep
    target: "src/billing/**:::\\s*number\\b"
    expect: absent
evidence:
  - source: transcript
    ref: claude:9b1e/L412
    quote: "não usa number pra dinheiro, usa Money"
  - source: git
    ref: revert:4a7c21e
created: 2026-11-28
supersedes: []
overrides: []
related: []
tags: [billing, money]
---
Valores monetários usam o tipo `Money`, nunca `number`. **Por quê:** arredondamento
de float causou diferença de centavos na fatura (revert 4a7c21e).
