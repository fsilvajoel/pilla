# Refinamento funcional E10-F02

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação: conferi o plano contra RFC-001 M2, RFC-004 §3, RFC-005 §5/§6, `docs/plano/E10.md` D5, o código em `people/public`, `treasury/public`, `payments/public`, `treasury/http` e `apps/api/scripts/seed.mts` e os testes
das portas e de `GET /accounts`, e os critérios A<n> contra `criteria`/`scenarios` do `estado.json`. Só leitura de código; nenhum teste
rodado.

## Requisitos
- [x] A1 a A5 têm saída observável e o código atende.
- [x] A1 completado com `personExists` (o teste existe, título "C2: personExists...").
- [x] Contrato corrigido: todas as portas recebem `db: Database` como 1º parâmetro; `findPersonNames` recebe `readonly string[]`.
- [x] A6 (depcruise) marcado como verificado por ferramenta; não está em `criteria` do estado.
- [x] Seed: `ON CONFLICT (id) DO NOTHING` (seed.mts); PEND-01 resolvida em 20/11.
- [ ] IDs C1/C2 repetidos entre os testes de pessoa; `GET /accounts` tem C13/C14 de `balanceCents`, que são da E12. Só anotado.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E10-T03 | ok | ok |
| E10-T04 | ok | ok |

## Veredito
ajustado (rodada 1)

## Mudanças
- `plano.md`: A1 completo, A6 marcado como verificado por ferramenta, contrato com `db`, seed com `ON CONFLICT (id)` e PEND-01 resolvida; anotadas as portas `personHasCpf` e `confirmedAllocationsByLoans` (outras features).

## Pendências de PM
Nenhuma.
