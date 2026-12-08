# verify --fix anchor hash checks

Build: `pnpm typecheck`
Run unit: `pnpm vitest run packages/verify/src/cascade.test.ts packages/cli/src/verify.test.ts --reporter=verbose`

## Intent

Uma memória ancorada em código cujo arquivo mudou, mas cujo check decisivo passou, fica `active`
no relatório, só que `verify --fix` não grava o hash novo da âncora nem `verified`. A cada execução
o hash continua diferente, e se o check um dia der `unknown` ela cai em `suspect` por uma mudança já
confirmada. O passo 3 da cascata em `docs/design.md` diz: "Todos `pass` → atualiza o hash e
`verified`". Quando isso entrar, `verify --fix` grava o hash atual das âncoras e
`verified: {at, commit: HEAD, by: deterministic}` sempre que a memória passa sem falha e algum hash
mudou.

4 checks in 1 slice · 0 one-way doors · 0 open, of which 0 block

## Checks

### S1 - --fix grava o hash confirmado

**C1** - Memória sem check com `fail`, com ao menos um `pass` e hash de âncora diferente do atual: `refreshVerified` devolve `true`, grava o hash atual da âncora e `verified = {at: hoje, commit: HEAD, by: deterministic}`
Proof: run unit | ✓ packages/verify/src/cascade.test.ts > refreshVerified > pass com âncora mudada grava hash e verified

**C2** - Com algum check `fail`, ou sem nenhum `pass`, ou com todos os hashes já iguais: `refreshVerified` devolve `false` e não muda `anchors` nem `verified`
Proof: run unit | ✓ packages/verify/src/cascade.test.ts > refreshVerified > fail, sem pass ou hash igual não mudam nada

**C3** - `verify --fix` grava no arquivo da memória o hash novo da âncora e `by: deterministic`; a execução seguinte não imprime a memória (segue `active` sem hash mudado)
Proof: run unit | ✓ packages/cli/src/verify.test.ts > verify --fix > grava hash de âncora confirmado e a próxima execução fica limpa

**C4** - Âncora sem `hash` não ganha hash nem `verified` no `--fix`, como em `verifyMemory`, que não a rastreia
Proof: run unit | ✓ packages/verify/src/cascade.test.ts > refreshVerified > âncora sem hash não é regravada

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| condições que bloqueiam, C2 + C4 (5) | fail C2 · sem checks C2 · só unknown C2 · hash igual C2 · âncora sem hash C4 | - |
| campos gravados (2) | anchors[].hash C1 C3 · verified C1 C3 | - |

## Swept

- validation: n/a - sem entrada nova
- failure modes: n/a - sem git, `verified.commit` vira `unknown`, como no `--llm`
- idempotency: C3 - a segunda execução não regrava nada
- authorization: n/a - CLI local
- concurrency: n/a - execução sequencial
- data lifecycle: C3
- dependency failure: n/a - sem chamada externa
- state transitions: C2
- observability: existing - o `--fix` já imprime quantas memórias gravou

## Handoff

- **Settled mid-build:** none
- **Dispatched:** Verifier at `5a0dfd3` (range main..HEAD) - returned FAIL twice; findings closed by f85ac15
- **Boundary:** none
- **Abandoned:** none
