# Refinamento funcional E10-F01

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação: conferi o plano contra PRD-001, RFC-005 §4, `docs/plano/E10.md` D4, o código em `apps/api/src/lending/domain/loan-transitions.ts` e na migração de `loans.account_id` e os testes
`loan-transitions.test.ts` e `infra/loans-account.test.ts`, e os critérios A<n> contra `criteria`/`scenarios` do `estado.json`. Só leitura de código; nenhum teste
rodado.

## Requisitos
- [x] A1 a A5 têm saída observável e o código atende.
- [x] RFC-005 §4 (linha de `account_id` e check) já ajustada.
- [x] "Casos de teste" corrigido: não há C1 a C8 por status; C1 é um `it.each` (7 status × 6 funções), C2 (A1), C3 (A2), C4 (A3), C5 (A4) e C9 a C11 (A5, PGlite). C6 a C8 não existem.
- [ ] A5 é verificado por teste PGlite marcado como `unit` no estado; só anotado.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E10-T01 | ok | ok |
| E10-T02 | ok | ok |

## Veredito
ajustado (rodada 1)

## Mudanças
- `plano.md`: seção "Casos de teste" reescrita conforme os testes reais; risco da RFC-005 marcado como feito.
- Os cartões citam `bia`/`baidu` (trabalhadores obsoletos); só anotado, sem mudança.

## Pendências de PM
Nenhuma.
