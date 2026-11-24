# Refinamento funcional E10-F10

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação: conferi o plano contra PRD-001 RF-11 a RF-13 e RF-16 a RF-18, DEC-E10-05, o código em `apps/web/e2e/loans.e2e.ts` (só leitura) e os testes
E2E C1 a C4, e os critérios A<n> contra `criteria`/`scenarios` do `estado.json`. Só leitura de código; nenhum teste
rodado.

## Requisitos
- [x] A1/A2 e C1 a C4 batem com `loans.e2e.ts` (console/pageerror conferidos; C1 edita para 6.000,00 e confere as parcelas).
- [x] C3 corrigido: o E2E confere o rótulo pt-BR "Baixado como perda" (não "WRITTEN_OFF") e a caixa de confirmação (DEC-E10-05).
- [x] DEF-011 não afeta C1 (contrato normal).

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E10-T18 | ok | ok |

## Veredito
ajustado (rodada 1)

## Mudanças
- `plano.md`: C3 com o rótulo pt-BR e a confirmação; nota sobre DEF-011 em C1.

## Pendências de PM
Nenhuma.
