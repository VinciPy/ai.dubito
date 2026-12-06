---
id: flaky-checkout
type: gotcha
scope: team
created: 2026-12-05
checks:
  - kind: data
    target: ci/results.csv
    query: >
      select avg(failed) as v, count(*) as n
      from source where name = 'test_checkout'
    expect: { gt: 0.05 }
    min_n: 20
    hysteresis: { fail_below: 0.03, pass_above: 0.07 }
evidence:
  - source: ci
    ref: ci/results.csv
---
O `test_checkout` é instável: se falhar, rode de novo antes de investigar.
