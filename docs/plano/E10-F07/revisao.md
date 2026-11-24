# Refinamento funcional E10-F07

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação: conferi o plano contra PRD-001 RF-16, RFC-004 §3/§6/§7, RN-C19, DEC-E10-05, o código em `loans.controller.ts` (write-off) e `LoansService` e os testes
HTTP da baixa, e os critérios A<n> contra `criteria`/`scenarios` do `estado.json`. Só leitura de código; nenhum teste
rodado.

## Requisitos
- [x] A1 a A4 têm saída observável e o código atende; 409 `LOAN_NOT_ACTIVE` (C6) e auditoria `loan.written_off` conferidos.
- [x] Contrato completado: 404 para contrato desconhecido (C7b); `If-Match` ausente também dá 409 (C7).
- [x] Risco alinhado a DEC-E10-05 (motivo + caixa de confirmação).
- [ ] Estado divergente (só apontado): scenario "C5-schema" duplicado; C7b fora de `scenarios`.
- [ ] Os cartões citam `bia`/`baidu` (obsoletos); só anotado.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E10-T13 | ok | ok |
| E10-T14 | ok | ok |

## Veredito
ajustado (rodada 1)

## Mudanças
- `plano.md`: A4 com `If-Match` ausente e 404, casos C5 a C7b, contrato com 404 e auditoria, risco com DEC-E10-05.

## Pendências de PM
Nenhuma.
